// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Single source of truth for which plugin page is active. Published from
// LOCATION_CHANGE, so it lands before the commit that toggles the keep-alive
// host's display. Host and page read the same value; no second lifecycle to
// skew against.

import { matchPluginPagePath, safeDecode } from "@renderer/utils/urlHelpers";

// The keep-alive registry key, so the host compares without re-deriving.
export type PluginPageKey = string;

export function pluginPageKey(pluginId: string, pageId: string): PluginPageKey {
  return `${pluginId}::${pageId}`;
}

export function pluginPageKeyFromPath(pathName: string): PluginPageKey | null {
  const match = matchPluginPagePath(pathName);
  if (!match) return null;
  const pluginId = safeDecode(match.params.pluginId);
  const pageId = safeDecode(match.params.pageId);
  if (!pluginId || !pageId) return null;
  return pluginPageKey(pluginId, pageId);
}

let activeKey: PluginPageKey | null = null;
// Before the first location lands, isPluginPageActive fails open: a gate must
// never stall a page that rendered ahead of the router (boot, tests).
let initialized = false;
const listeners: (() => void)[] = [];

export function setActivePluginPage(key: PluginPageKey | null): void {
  const wasInitialized = initialized;
  initialized = true;
  // The first call always notifies, even for null: it flips callers off the
  // fail-open default, which is itself a change they must see.
  if (wasInitialized && activeKey === key) return;
  activeKey = key;
  for (const listener of [...listeners]) listener();
}

export function getActivePluginPage(): PluginPageKey | null {
  return activeKey;
}

export function isPluginPageActive(key: PluginPageKey): boolean {
  return initialized ? activeKey === key : true;
}

export function subscribeActivePluginPage(listener: () => void): () => void {
  listeners.push(listener);
  return () => {
    const index = listeners.indexOf(listener);
    if (index !== -1) listeners.splice(index, 1);
  };
}

// Test-only — restores the pre-router state so cases can't leak activation
// into each other.
export function __resetPluginPageActivationForTests(): void {
  activeKey = null;
  initialized = false;
  listeners.length = 0;
}
