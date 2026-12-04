// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";

import { resolveUserPluginsRoot } from "@shared/plugins/pluginsRoot";
import { app } from "electron";
import log from "electron-log";

import {
  isRealPathInsideRootSync,
  realpathSyncWithVfsFallback,
} from "../utils/resolveInsideDirectory";

import type { PluginSource } from "@lore-vcs/desktop-plugins-sdk";

export interface DiscoveredPlugin {
  source: PluginSource;
  path: string;
}

export interface DiscoveryOptions {
  devPaths?: string[];
}

// Three sources, scanned in priority order:
//   bundled → <app>/resources/plugins (or <Contents>/Resources/plugins in prod)
//   user    → {appData}/lore-desktop/plugins
//   dev     → each path passed via --plugin-dev-path
export function discoverPlugins(
  options: DiscoveryOptions = {}
): DiscoveredPlugin[] {
  const results: DiscoveredPlugin[] = [];

  for (const dir of bundledRoots()) {
    pushFrom(results, "bundled", dir);
  }

  pushFrom(results, "user", userRoot());

  for (const dev of options.devPaths ?? []) {
    // Dev paths point at a plugin dir directly, not a root containing
    // scoped subdirs. Only scan contents if a package.json is absent.
    if (!existsSync(dev)) {
      log.warn(`[plugins] --plugin-dev-path does not exist: ${dev}`);
      continue;
    }
    // Dev paths are explicitly opt-in via CLI so a symlink here is the
    // user's own choice; resolve but don't require containment against a root.
    const resolvedDev = safeRealpath(dev);
    if (!resolvedDev) continue;
    if (existsSync(path.join(resolvedDev, "package.json"))) {
      results.push({ source: "dev", path: resolvedDev });
    } else {
      pushFrom(results, "dev", resolvedDev);
    }
  }

  return results;
}

function bundledRoots(): string[] {
  const roots: string[] = [];
  // Dev mode: plugins are scope-nested pnpm workspace packages under
  // packages/plugins. The scan walks scope dirs (names beginning with `@`)
  // and loads each package.json, which serves as both the workspace and
  // plugin manifest.
  if (!app.isPackaged) {
    roots.push(path.join(app.getAppPath(), "packages", "plugins"));
  }
  // Packaged: electron-builder drops the built plugin artifacts into
  // process.resourcesPath/plugins.
  if (process.resourcesPath) {
    roots.push(path.join(process.resourcesPath, "plugins"));
  }
  return roots.filter((r, i) => roots.indexOf(r) === i);
}

// Single source for the user-installed plugins root; install and uninstall
// derive every on-disk destination from it.
export function userRoot(): string {
  return resolveUserPluginsRoot(app.getPath("appData"));
}

function pushFrom(
  out: DiscoveredPlugin[],
  source: PluginSource,
  root: string
): void {
  if (!existsSync(root)) return;

  // Resolve the root's realpath once; every discovered plugin must still
  // live under this prefix to block symlink escapes.
  const rootReal = safeRealpath(root);
  if (!rootReal) return;

  let scopes: string[];
  try {
    scopes = readdirSync(root);
  } catch (e) {
    log.warn(`[plugins] failed to read ${root}: ${(e as Error).message}`);
    return;
  }

  for (const scope of scopes) {
    if (!scope.startsWith("@")) continue;
    const scopeDir = path.join(root, scope);
    if (!safeIsDirectory(scopeDir)) continue;

    let names: string[];
    try {
      names = readdirSync(scopeDir);
    } catch {
      continue;
    }

    for (const name of names) {
      // Dot-prefixed entries are the installer's staging/previous dirs (or
      // editor droppings), never plugins — a leftover one must not load.
      if (name.startsWith(".")) continue;
      const pluginDir = path.join(scopeDir, name);
      if (!safeIsDirectory(pluginDir)) continue;
      const pkgJsonPath = path.join(pluginDir, "package.json");
      if (!existsSync(pkgJsonPath)) continue;

      // A "plugin" declares a top-level `plugin` field. This lets shared
      // support packages live under packages/plugins/ without being mounted
      // as plugins (and without manifestParser logging a noisy error for
      // them every startup).
      if (!hasPluginField(pkgJsonPath)) continue;

      // Reject anything whose realpath escapes the discovery root. A symlink
      // at <plugins root>/@evil -> /tmp/attacker would otherwise make the
      // root pointer-transparent.
      const pluginReal = safeRealpath(pluginDir);
      if (!pluginReal) continue;
      if (!isRealPathInsideRootSync(root, rootReal, pluginDir, pluginReal)) {
        log.warn(
          `[plugins] rejected ${pluginDir}: realpath ${pluginReal} escapes ${rootReal}`
        );
        continue;
      }

      out.push({ source, path: pluginReal });
    }
  }
}

function safeIsDirectory(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function hasPluginField(pkgJsonPath: string): boolean {
  try {
    const raw = readFileSyncSafe(pkgJsonPath);
    if (raw === null) return false;
    const parsed = JSON.parse(raw) as { plugin?: unknown };
    return (
      parsed != null &&
      typeof parsed === "object" &&
      typeof parsed.plugin === "object" &&
      parsed.plugin !== null
    );
  } catch {
    return false;
  }
}

function readFileSyncSafe(p: string): string | null {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

function safeRealpath(p: string): string | null {
  try {
    // .native matches the canonicalization used elsewhere (case restoration on
    // case-insensitive filesystems); falls back to the portable call on a
    // VFS mount (SWFS, FUSE) that rejects the native one. See
    // realpathSyncWithVfsFallback for why.
    return realpathSyncWithVfsFallback(p);
  } catch {
    return null;
  }
}
