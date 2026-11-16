// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFileSync } from "fs";
import path from "path";

import {
  type PluginManifest,
  type PluginSource,
  type PluginTrust,
} from "../types";
import { AccessParseError, parseAccess } from "./access";

export type ManifestError =
  | { kind: "missing-package-json"; path: string }
  | { kind: "invalid-json"; path: string; message: string }
  | { kind: "invalid-name"; path: string; name: unknown }
  | { kind: "missing-version"; path: string }
  | { kind: "missing-engines-lore"; path: string }
  | { kind: "missing-main"; path: string }
  | { kind: "unsafe-main"; path: string; main: string }
  | { kind: "unsafe-renderer"; path: string; renderer: string }
  | { kind: "invalid-renderer"; path: string; renderer: unknown }
  | {
      kind: "unknown-field";
      path: string;
      field: string;
      hint: string;
    }
  | {
      kind: "invalid-access";
      path: string;
      entry: string;
      reason: string;
    };

export type ManifestResult =
  | { ok: true; manifest: PluginManifest }
  | { ok: false; error: ManifestError };

// Plugin names follow npm scoped-package grammar: @scope/name. Unscoped
// packages are rejected.
export const PLUGIN_NAME_PATTERN =
  /^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

// The complete set of allowed fields under the "plugin" section. Exported so
// the CLI scaffold is typed against the same list the loader enforces.
export const ALLOWED_PLUGIN_FIELDS = ["main", "renderer", "access"] as const;
export type AllowedPluginField = (typeof ALLOWED_PLUGIN_FIELDS)[number];

// Source-based trust tier: bundled/dev are "verified", user-installed are
// "unsigned". Drives UI affordances and future signed-manifest verification —
// not enforcement.
function deriveTrust(source: PluginSource): PluginTrust {
  return source === "user" ? "unsigned" : "verified";
}

export function parseManifest(
  pluginDir: string,
  source: PluginSource
): ManifestResult {
  const pkgPath = path.join(pluginDir, "package.json");

  let raw: string;
  try {
    raw = readFileSync(pkgPath, "utf-8");
  } catch {
    return {
      ok: false,
      error: { kind: "missing-package-json", path: pkgPath },
    };
  }

  let pkg: unknown;
  try {
    pkg = JSON.parse(raw);
  } catch (e) {
    return {
      ok: false,
      error: {
        kind: "invalid-json",
        path: pkgPath,
        message: (e as Error).message,
      },
    };
  }

  if (!isRecord(pkg)) {
    return {
      ok: false,
      error: {
        kind: "invalid-json",
        path: pkgPath,
        message: "expected object",
      },
    };
  }

  const name = pkg.name;
  if (typeof name !== "string" || !PLUGIN_NAME_PATTERN.test(name)) {
    return { ok: false, error: { kind: "invalid-name", path: pkgPath, name } };
  }

  if (typeof pkg.version !== "string" || pkg.version.length === 0) {
    return { ok: false, error: { kind: "missing-version", path: pkgPath } };
  }

  const engines = isRecord(pkg.engines) ? pkg.engines : undefined;
  const enginesLore =
    engines && typeof engines.lore === "string" ? engines.lore : "";
  if (!enginesLore) {
    return {
      ok: false,
      error: { kind: "missing-engines-lore", path: pkgPath },
    };
  }

  const pluginSection = isRecord(pkg.plugin) ? pkg.plugin : {};

  // Reject unknown fields in the plugin section. Only name,
  // version, main, renderer, access, and engines.lore are allowed.
  // contributes and activationEvents are legacy fields that have been
  // replaced by provide() and activateEagerly() respectively.
  for (const key of Object.keys(pluginSection)) {
    if (!(ALLOWED_PLUGIN_FIELDS as readonly string[]).includes(key)) {
      const hint =
        key === "contributes"
          ? "use provide() in the renderer entry instead"
          : key === "activationEvents"
            ? "use activateEagerly() in register() instead"
            : "this field is not recognized";
      return {
        ok: false,
        error: {
          kind: "unknown-field",
          path: pkgPath,
          field: `plugin.${key}`,
          hint,
        },
      };
    }
  }

  const main = typeof pluginSection.main === "string" ? pluginSection.main : "";
  if (!main) {
    return { ok: false, error: { kind: "missing-main", path: pkgPath } };
  }

  // Reject absolute paths and ".." traversal in plugin.main up front. The
  // loader repeats this after path.resolve, but catching it here records the
  // manifest-level violation in the registry.
  if (isUnsafeRelativePath(main)) {
    return {
      ok: false,
      error: { kind: "unsafe-main", path: pkgPath, main },
    };
  }

  // plugin.renderer is optional. When present, it must be a non-empty string
  // and pass the same path safety checks as plugin.main.
  let renderer: string | undefined;
  if (pluginSection.renderer !== undefined) {
    if (
      typeof pluginSection.renderer !== "string" ||
      pluginSection.renderer.length === 0
    ) {
      return {
        ok: false,
        error: {
          kind: "invalid-renderer",
          path: pkgPath,
          renderer: pluginSection.renderer,
        },
      };
    }
    renderer = pluginSection.renderer;
    if (isUnsafeRelativePath(renderer)) {
      return {
        ok: false,
        error: { kind: "unsafe-renderer", path: pkgPath, renderer },
      };
    }
  }

  // Access grants: must be an array of strings when present; absent defaults
  // to []. Non-array or non-string entries are hard errors (no silent filter).
  const rawAccess = pluginSection.access;
  let access: readonly string[];
  if (rawAccess === undefined) {
    access = [];
  } else if (!Array.isArray(rawAccess)) {
    return {
      ok: false,
      error: {
        kind: "invalid-access",
        path: pkgPath,
        entry: "(non-array)",
        reason: "plugin.access must be an array",
      },
    };
  } else {
    for (const entry of rawAccess) {
      if (typeof entry !== "string") {
        return {
          ok: false,
          error: {
            kind: "invalid-access",
            path: pkgPath,
            entry: String(entry),
            reason: "every entry in plugin.access must be a string",
          },
        };
      }
    }
    const stringEntries = rawAccess as string[];
    try {
      parseAccess(stringEntries);
    } catch (e) {
      if (e instanceof AccessParseError) {
        return {
          ok: false,
          error: {
            kind: "invalid-access",
            path: pkgPath,
            entry: e.entry,
            reason: e.reason,
          },
        };
      }
      throw e;
    }
    access = stringEntries;
  }

  const description =
    typeof pkg.description === "string" ? pkg.description : undefined;

  const trust = deriveTrust(source);

  return {
    ok: true,
    manifest: {
      id: name,
      version: pkg.version,
      description,
      enginesLore,
      main,
      ...(renderer !== undefined ? { renderer } : {}),
      access,
      trust,
    },
  };
}

export function describeManifestError(error: ManifestError): string {
  switch (error.kind) {
    case "missing-package-json":
      return `package.json not found at ${error.path}`;
    case "invalid-json":
      return `package.json at ${error.path} is not valid JSON: ${error.message}`;
    case "invalid-name":
      return `package.json "name" must match @publisher/plugin-name (got ${JSON.stringify(error.name)}) at ${error.path}`;
    case "missing-version":
      return `package.json "version" is required at ${error.path}`;
    case "missing-engines-lore":
      return `package.json "engines.lore" is required at ${error.path}`;
    case "missing-main":
      return `package.json "plugin.main" is required at ${error.path}`;
    case "unsafe-main":
      return `package.json "plugin.main" must be a relative path within the plugin directory (got ${JSON.stringify(error.main)}) at ${error.path}`;
    case "unsafe-renderer":
      return `package.json "plugin.renderer" must be a relative path within the plugin directory (got ${JSON.stringify(error.renderer)}) at ${error.path}`;
    case "invalid-renderer":
      return `package.json "plugin.renderer" must be a non-empty string when present (got ${JSON.stringify(error.renderer)}) at ${error.path}`;
    case "unknown-field":
      return `package.json "plugin" contains unknown field "${error.field}" (${error.hint}) at ${error.path}`;
    case "invalid-access":
      return `plugin.access entry ${JSON.stringify(error.entry)} is invalid: ${error.reason} at ${error.path}`;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// Shared guard for manifest-declared relative paths: rejects absolute paths
// and any path containing ".." segments (cross-platform separator split).
function isUnsafeRelativePath(p: string): boolean {
  return path.isAbsolute(p) || p.split(/[\\/]/).includes("..");
}
