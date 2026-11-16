// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// LORE_PLUGIN_DEV_ROOTS names the folders the dev server may serve linked
// plugin folders from (the ones added with "Link a plugin folder" on the
// Plugins screen): each root goes into Vite's `server.fs.allow`, so /@fs/
// can transform the folder's dist/ bundle, and into the React Fast Refresh
// exclusion so the refresh preamble is not injected into it. Entries are
// separated by the platform's path-list delimiter, like PATH. Only `pnpm
// dev` reads it — packaged builds serve plugins over urc-plugin:// and
// ignore it.

import path from "node:path";

import { pluginBundleRefreshExcludes } from "./pluginBundleRefreshExclude";

export function parsePluginDevRoots(
  value: string | undefined,
  delimiter: string = path.delimiter
): string[] {
  if (!value) return [];

  // Null-prototype: keys are user-supplied absolute paths.
  const seen: Record<string, true> = Object.create(null);
  const roots: string[] = [];
  for (const entry of value.split(delimiter)) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const resolved = path.resolve(trimmed);
    if (seen[resolved]) continue;
    seen[resolved] = true;
    roots.push(resolved);
  }
  return roots;
}

export interface PluginDevServing {
  fsAllow: string[];
  refreshExclude: RegExp[];
}

// Both halves of serving a linked plugin folder in dev, derived from one parse
// of the variable: a root that /@fs/ may serve from but that Fast Refresh does
// not skip injects the refresh preamble into a pre-built bundle, and the import
// throws. Computing them together is what keeps the two lists from drifting.
export function pluginDevServing(
  envValue: string | undefined,
  base: { projectRoot: string; userPluginsRoot: string }
): PluginDevServing {
  const roots = parsePluginDevRoots(envValue);
  return {
    fsAllow: [base.projectRoot, base.userPluginsRoot, ...roots],
    refreshExclude: pluginBundleRefreshExcludes(roots),
  };
}
