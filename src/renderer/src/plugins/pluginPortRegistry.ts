// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-plugin transport port registry (renderer-side).
//
// The bridge-registry middleware writes here when the `plugin:port` IPC
// arrives carrying the transferable MessagePort. Bridges subscribe to a
// per-plugin slot to wire their port-receive handlers the moment the port
// becomes available — bridges may be created before the port arrives
// because IPC delivery is FIFO and PLUGIN_ACTIVATED precedes PLUGIN_PORT.
//
// Slot states:
//   - "pending": bridge IPC listeners are primary; no port to wire yet.
//   - "live": port wrapped + attached; main routes through the port and
//     stops broadcasting via PLUGIN_EVENT_BROADCAST.
//   - "unavailable": handoff timeout elapsed without a port; bridge falls
//     back to the IPC channels (never removed) since main keeps broadcasting.
//
// Slots are cleared on PLUGIN_DEACTIVATED so activate/deactivate doesn't
// leak listeners or wrapped ports.

import type { PluginPort } from "@lore-vcs/desktop-plugins-sdk";

export type PluginPortState = "pending" | "live" | "unavailable";

interface PluginPortSlot {
  state: PluginPortState;
  port: PluginPort | null;
  // Listeners receive the new snapshot on every transition; the bridge-side
  // consumer subscribes here to know when to install its port-receive handler.
  listeners: Set<(snapshot: PluginPortSnapshot) => void>;
}

export interface PluginPortSnapshot {
  state: PluginPortState;
  port: PluginPort | null;
}

// Null-prototype: plugin ids are user-controlled, so a prototype-named id
// must not resolve ensureSlot to Object.prototype's member.
const slots: Record<string, PluginPortSlot> = Object.create(null);

function ensureSlot(pluginId: string): PluginPortSlot {
  let slot = slots[pluginId];
  if (!slot) {
    slot = {
      state: "pending",
      port: null,
      listeners: new Set(),
    };
    slots[pluginId] = slot;
  }
  return slot;
}

function snapshotOf(slot: PluginPortSlot): PluginPortSnapshot {
  return { state: slot.state, port: slot.port };
}

function notify(slot: PluginPortSlot): void {
  const snapshot = snapshotOf(slot);
  for (const listener of slot.listeners) {
    try {
      listener(snapshot);
    } catch (err) {
      console.error("[plugins/transport] port registry listener threw", err);
    }
  }
}

// Put the slot in "pending" on plugin activation, before the port arrives.
export function reservePluginPortSlot(pluginId: string): void {
  ensureSlot(pluginId);
}

// Called on PLUGIN_PORT IPC. Stores the wrapper for the bridge's
// port-receive consumer. Notifies listeners so bridges wire up.
export function setPluginPortLive(pluginId: string, port: PluginPort): void {
  const slot = ensureSlot(pluginId);
  slot.state = "live";
  slot.port = port;
  notify(slot);
}

// Called on the handoff timeout. Bridges keep using the IPC fallback —
// "unavailable" signals the host-side port slot was never populated.
export function setPluginPortUnavailable(pluginId: string): void {
  const slot = ensureSlot(pluginId);
  if (slot.state !== "pending") return;
  slot.state = "unavailable";
  slot.port = null;
  notify(slot);
}

// Called on PLUGIN_DEACTIVATED. Disposes the wrapped port, then clears the slot.
export function clearPluginPort(pluginId: string): void {
  const slot = slots[pluginId];
  if (!slot) return;
  if (slot.port) {
    try {
      slot.port.dispose();
    } catch {
      // intentionally empty
    }
  }
  slot.listeners.clear();
  delete slots[pluginId];
}

export function getPluginPortSnapshot(
  pluginId: string
): PluginPortSnapshot | null {
  const slot = slots[pluginId];
  if (!slot) return null;
  return snapshotOf(slot);
}

// Subscribe to slot transitions. Invoked synchronously with the current
// snapshot before returning so the caller doesn't miss an already-live state.
export function subscribePluginPort(
  pluginId: string,
  listener: (snapshot: PluginPortSnapshot) => void
): () => void {
  const slot = ensureSlot(pluginId);
  slot.listeners.add(listener);
  try {
    listener(snapshotOf(slot));
  } catch (err) {
    console.error(
      "[plugins/transport] port registry listener threw on subscribe",
      err
    );
  }
  return () => {
    const current = slots[pluginId];
    if (!current) return;
    current.listeners.delete(listener);
  };
}

// Test-only — clears every slot. Required between unit tests because the
// registry is a module-level singleton.
export function __resetPluginPortRegistryForTests(): void {
  for (const id of Object.keys(slots)) {
    clearPluginPort(id);
  }
}
