// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Public facade for the plugin manager. Consumers outside this directory
// should import from here, keeping the internal layout free to evolve.

import { getMainPluginRuntime } from "../MainPluginRuntime";

import type { HostEventForwarder } from "../hostEventForwarder";

export { initPluginManager } from "./init";
export { shutdownPlugins } from "./deactivation";
export type { InitPluginManagerOptions } from "./state";

// The plugin-management IPC module needs the runtime instance itself (the
// PLUGIN_MGMT_* handlers are methods on it), so the facade re-exports the
// singleton accessor rather than growing a wrapper per method.
export { getMainPluginRuntime };

export function getInitMs(): number | null {
  return getMainPluginRuntime()?.initMs ?? null;
}

// Exposes the host event forwarder so the rest of the main process can emit
// host events at the right state-transition sites. Null before init or after
// shutdown.
export function getHostEventForwarder(): HostEventForwarder | null {
  return getMainPluginRuntime()?.eventForwarder ?? null;
}

export function isPluginActive(pluginId: string): boolean {
  return Boolean(getMainPluginRuntime()?.active[pluginId]);
}

// Per-plugin transport port slot accessor; used by deactivation to release
// handles. Null when the plugin is not active or port creation failed.
export function getPluginPort(
  pluginId: string
): Electron.MessagePortMain | null {
  return getMainPluginRuntime()?.ports[pluginId] ?? null;
}

// Number of currently-allocated per-plugin port slots; used by the
// activate/deactivate stress test to assert no MessagePortMain handles leak.
export function getPluginPortSlotCount(): number {
  return Object.keys(getMainPluginRuntime()?.ports ?? {}).length;
}

// Resolve a pluginId to the plugin's on-disk directory, so the
// urc-plugin:// protocol handler can serve plugin bundles. Uses
// pluginPathIndex rather than `active` because manifest-time page
// contributions render before activation — the path must resolve even when
// the plugin hasn't activated. Null if the plugin is unknown.
export function getPluginResolvedPath(pluginId: string): string | null {
  return getMainPluginRuntime()?.pluginPathIndex[pluginId] ?? null;
}
