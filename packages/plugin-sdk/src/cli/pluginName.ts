// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Plugin id rules for the scaffolding CLI. The host decides what it will load,
// and both host and CLI take that decision from ../manifest/parseManifest, so
// the CLI can neither scaffold a plugin the app rejects nor refuse an id the
// app would accept.
//
// The scaffolder joins the scope and the name straight into a directory path,
// so the pattern's anchoring, the single "/", and the requirement that each
// segment start with [a-z0-9] are what stop prompt input from escaping the
// plugins directory. Nothing here may loosen it.
import { PLUGIN_NAME_PATTERN } from "../manifest/parseManifest";

export type PluginIdResult = { ok: true } | { ok: false; message: string };

export interface ParsedPluginId {
  scope: string;
  name: string;
}

const EXAMPLE_PLUGIN_ID = "@acme/my-plugin";

const ALLOWED_LEADING_CHARACTER = /^[a-z0-9]/;

export function validatePluginId(id: string): PluginIdResult {
  if (PLUGIN_NAME_PATTERN.test(id)) {
    return { ok: true };
  }
  return { ok: false, message: explainInvalidPluginId(id) };
}

// The pattern is the guard: it is re-tested here rather than trusting the
// caller to have validated, so a bad id yields undefined instead of a
// half-parsed path segment.
export function parsePluginId(id: string): ParsedPluginId | undefined {
  if (!PLUGIN_NAME_PATTERN.test(id)) {
    return undefined;
  }
  const separator = id.indexOf("/");
  return { scope: id.slice(1, separator), name: id.slice(separator + 1) };
}

// Only reached once PLUGIN_NAME_PATTERN has already rejected the id. These
// checks pick the most useful wording; none of them decides the verdict, so
// they can never make the CLI stricter or looser than the host.
function explainInvalidPluginId(id: string): string {
  if (!id.startsWith("@")) {
    return `Plugin id must be scoped and start with @ (e.g. ${EXAMPLE_PLUGIN_ID}); unscoped names are rejected.`;
  }

  const separatorCount = id.split("/").length - 1;
  if (separatorCount === 0) {
    return `Plugin id is missing the / between scope and name (e.g. ${EXAMPLE_PLUGIN_ID}).`;
  }
  if (separatorCount > 1) {
    return `Plugin id must contain exactly one / (e.g. ${EXAMPLE_PLUGIN_ID}); nested paths are rejected.`;
  }

  if (/[A-Z]/.test(id)) {
    return `Plugin id must be lowercase; uppercase letters are not allowed (e.g. ${EXAMPLE_PLUGIN_ID}).`;
  }

  const separator = id.indexOf("/");
  const scope = id.slice(1, separator);
  const name = id.slice(separator + 1);
  if (scope.length === 0 || name.length === 0) {
    return `Plugin id needs a non-empty scope and name (e.g. ${EXAMPLE_PLUGIN_ID}).`;
  }
  if (!ALLOWED_LEADING_CHARACTER.test(scope)) {
    return `Plugin id scope must start with a lowercase letter or a digit (got @${scope}).`;
  }
  if (!ALLOWED_LEADING_CHARACTER.test(name)) {
    return `Plugin id name must start with a lowercase letter or a digit (got ${name}).`;
  }

  return `Plugin id may only contain lowercase letters, digits, dot, hyphen and underscore (e.g. ${EXAMPLE_PLUGIN_ID}).`;
}
