// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-plugin renderer bridge registry. The registry middleware writes into
// this module when main-side activation/deactivation messages arrive; plugin
// surfaces read from it via usePluginBridge(pluginId) and re-render when
// their plugin's bridge appears or disappears.

import { useSyncExternalStore } from "react";

import type { PluginBridge } from "@lore-vcs/desktop-plugins-sdk";

// Null-prototype: keys are plugin ids (user-controlled strings).
const registry: Record<string, PluginBridge> = Object.create(null);
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Non-React subscription for imperative callers that need to react
// when a bridge is registered or unregistered. Mirrors
// subscribeToRegistry in pluginDataStoreRegistry.
export function subscribeToBridgeRegistry(listener: () => void): () => void {
  return subscribe(listener);
}

// Imperative getter for non-React callers reacting to
// subscribeToBridgeRegistry. notify() runs synchronously inside
// registerPluginBridge, before React has re-rendered — so any value
// derived from a React render (a prop, a ref assigned during render,
// a useSyncExternalStore result) is still stale when the listener
// fires. This reads the registry directly, which is the source of
// truth at notification time.
export function getPluginBridge(pluginId: string): PluginBridge | null {
  return registry[pluginId] ?? null;
}

function notify(): void {
  for (const l of listeners) l();
}

export function registerPluginBridge(
  pluginId: string,
  bridge: PluginBridge
): void {
  registry[pluginId] = bridge;
  notify();
}

export function unregisterPluginBridge(pluginId: string): PluginBridge | null {
  const existing = registry[pluginId];
  if (existing) {
    delete registry[pluginId];
    notify();
    return existing;
  }
  return null;
}

export function usePluginBridge(pluginId: string): PluginBridge | null {
  return useSyncExternalStore(
    subscribe,
    () => registry[pluginId] ?? null,
    () => null
  );
}

// Test-only helper — clears all bridges and listeners between test cases.
export function __resetPluginBridgeRegistryForTests(): void {
  for (const key of Object.keys(registry)) {
    delete registry[key];
  }
  listeners.clear();
}
