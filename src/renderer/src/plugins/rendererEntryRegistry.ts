// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Module-level registry for renderer plugin entries. Retains the entry
// object returned by each plugin's definePluginRenderer() factory after a
// successful register(), tracks per-plugin activation state (has activate()
// run in this process?), and records the last-seen activation epoch for
// epoch gating.
//
// Two call sites write here:
//   1. rendererEntryLoader — stores the entry after register().
//   2. RendererPluginRuntime middleware — marks activation/deactivation,
//      records pending activations for the hydrate-before-load ordering
//      hazard, and drops the stale entry (removeEntry) before a reload.

import type {
  PluginBridge,
  PluginSource,
  PluginTrust,
} from "@lore-vcs/desktop-plugins-sdk";
import type { PluginRendererEntry } from "@lore-vcs/desktop-plugins-sdk/renderer";

// Per-plugin state tracked by the registry.
interface EntryRecord {
  entry: PluginRendererEntry<never>;
  // Whether activate() has been called (and returned/resolved) in this
  // renderer process. Reset on deactivation so a re-activation re-runs it.
  activated: boolean;
}

// Pending activation recorded when PLUGIN_ACTIVATED arrives before the
// entry has been loaded. The loader replays it once register() succeeds.
export interface PendingActivation {
  epoch: number;
  bridge: PluginBridge;
  version: string;
  source: PluginSource;
  trust: PluginTrust;
}

// Null-prototype: plugin ids are user-controlled strings.
const entries: Record<string, EntryRecord> = Object.create(null);
const lastSeenEpoch: Record<string, number> = Object.create(null);
const pendingActivations: Record<string, PendingActivation> =
  Object.create(null);

// --- Entry storage (rendererEntryLoader, plus the reload path) -----------

export function storeEntry(
  pluginId: string,
  entry: PluginRendererEntry<never>
): void {
  entries[pluginId] = { entry, activated: false };
}

export function getEntry(pluginId: string): PluginRendererEntry<never> | null {
  return entries[pluginId]?.entry ?? null;
}

// Deletes the entry only. lastSeenEpoch must survive so epoch gating still
// rejects stale events after a reload, and pendingActivations must survive
// because main activates a reloaded plugin's new instance *before* it tells
// the renderer to reload — that pending activation belongs to the next load
// and the loader has to replay it.
export function removeEntry(pluginId: string): void {
  delete entries[pluginId];
}

// --- Activation state ----------------------------------------------------

export function isActivated(pluginId: string): boolean {
  return entries[pluginId]?.activated === true;
}

export function markActivated(pluginId: string): void {
  const record = entries[pluginId];
  if (record) {
    record.activated = true;
  }
}

export function markDeactivated(pluginId: string): void {
  const record = entries[pluginId];
  if (record) {
    record.activated = false;
  }
}

// --- Epoch gating --------------------------------------------------------

export function getLastSeenEpoch(pluginId: string): number | undefined {
  return lastSeenEpoch[pluginId];
}

export function setLastSeenEpoch(pluginId: string, epoch: number): void {
  lastSeenEpoch[pluginId] = epoch;
}

// --- Pending activation (hydrate-before-load hazard) ---------------------

export function setPendingActivation(
  pluginId: string,
  epoch: number,
  bridge: PluginBridge,
  version: string,
  source: PluginSource,
  trust: PluginTrust
): void {
  pendingActivations[pluginId] = { epoch, bridge, version, source, trust };
}

export function takePendingActivation(
  pluginId: string
): PendingActivation | null {
  const pending = pendingActivations[pluginId];
  if (pending) {
    delete pendingActivations[pluginId];
    return pending;
  }
  return null;
}

// --- Test reset ----------------------------------------------------------

export function __resetRendererEntryRegistryForTests(): void {
  for (const id of Object.keys(entries)) {
    delete entries[id];
  }
  for (const id of Object.keys(lastSeenEpoch)) {
    delete lastSeenEpoch[id];
  }
  for (const id of Object.keys(pendingActivations)) {
    delete pendingActivations[id];
  }
}
