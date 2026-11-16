// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Maps pluginId -> absolute disk path. Seeded from the startup snapshot
// (see pluginStartupSnapshot.ts), then amended one plugin at a time as
// plugins come and go, so the plugin entry URL resolver can compose Vite
// /@fs/ URLs in dev without round-tripping to the main process per surface
// mount. In production builds the urc-plugin:// handler resolves disk paths
// internally; the registry is unused on that path.

// Null-prototype: keys are plugin ids (user-controlled strings).
const registry: Record<string, string> = Object.create(null);

export function setPluginPaths(paths: Record<string, string>): void {
  for (const [id, p] of Object.entries(paths)) {
    registry[id] = p;
  }
}

export function setPluginPath(pluginId: string, path: string): void {
  registry[pluginId] = path;
}

export function removePluginPath(pluginId: string): void {
  delete registry[pluginId];
}

export function getPluginPath(pluginId: string): string | null {
  return registry[pluginId] ?? null;
}

// Test-only helper — clears all paths between test cases.
export function __resetPluginPathRegistryForTests(): void {
  for (const key of Object.keys(registry)) {
    delete registry[key];
  }
}
