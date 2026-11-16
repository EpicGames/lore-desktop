// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-plugin data store registry. The runtime registers a store on
// PLUGIN_ACTIVATED and unregisters it on PLUGIN_DEACTIVATED; plugin
// surfaces read from it via usePluginDataStore(pluginId) and re-render
// when their plugin's store appears or disappears.

import { useSyncExternalStore } from "react";

import type { PerPluginDataStore } from "./pluginDataStoreAdapter";

// Null-prototype: keys are plugin ids (user-controlled strings).
const registry: Record<string, PerPluginDataStore> = Object.create(null);
const listeners = new Set<() => void>();

// Exported for non-React callers (e.g. HtmlMountAdapter's dormant-store
// path) that need to react when a plugin's store is registered.
export function subscribeToRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const l of listeners) l();
}

export function getPluginDataStore(
  pluginId: string
): PerPluginDataStore | null {
  return registry[pluginId] ?? null;
}

export function registerPluginDataStore(
  pluginId: string,
  store: PerPluginDataStore
): void {
  registry[pluginId] = store;
  notify();
}

export function unregisterPluginDataStore(
  pluginId: string
): PerPluginDataStore | null {
  const existing = registry[pluginId];
  if (existing) {
    delete registry[pluginId];
    notify();
    return existing;
  }
  return null;
}

export function usePluginDataStore(
  pluginId: string
): PerPluginDataStore | null {
  return useSyncExternalStore(
    subscribeToRegistry,
    () => registry[pluginId] ?? null,
    () => null
  );
}

// Test-only helper — clears all stores and listeners between test cases.
export function __resetPluginDataStoreRegistryForTests(): void {
  for (const key of Object.keys(registry)) {
    delete registry[key];
  }
  listeners.clear();
}
