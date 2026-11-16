// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Disposable } from "@lore-vcs/desktop-plugins-sdk";
import log from "electron-log";

import type { AccessGate } from "@shared/plugins/accessGate";

// Per-subscription coalescing window (~60fps). Per-plugin timers mean one
// slow subscriber doesn't hold up another.
const BATCH_WINDOW_MS = 16;

interface Subscription {
  pluginId: string;
  handler: (payloads: unknown[]) => void;
  pendingPayloads: unknown[];
  flushTimer: NodeJS.Timeout | null;
}

export interface EventDispatcher {
  subscribe(
    pluginId: string,
    gate: AccessGate,
    eventType: string,
    handler: (payloads: unknown[]) => void
  ): Disposable;
  emit(eventType: string, payload: unknown): void;
  disposeAllForPlugin(pluginId: string): void;
}

export function createEventDispatcher(): EventDispatcher {
  // Flat per-event-type subscription arrays; linear scans on emit are fine
  // given the bounded cardinality (event set x plugin count).
  // Null-prototype: event types reach emit() from plugin-authored grant
  // strings, so `emit("toString", …)` must find no list rather than
  // Object.prototype.toString.
  const subscriptions: Record<string, Subscription[]> = Object.create(null);

  function subscribe(
    pluginId: string,
    gate: AccessGate,
    eventType: string,
    handler: (payloads: unknown[]) => void
  ): Disposable {
    // Gate's onDenial sink handles logging; GrantDenied propagates to caller.
    gate.check("events", eventType);

    const sub: Subscription = {
      pluginId,
      handler,
      pendingPayloads: [],
      flushTimer: null,
    };

    const list = subscriptions[eventType] ?? (subscriptions[eventType] = []);
    list.push(sub);

    let disposed = false;
    return {
      dispose() {
        if (disposed) return;
        disposed = true;
        removeSubscription(eventType, sub);
      },
    };
  }

  function removeSubscription(eventType: string, sub: Subscription): void {
    if (sub.flushTimer) {
      clearTimeout(sub.flushTimer);
      sub.flushTimer = null;
    }
    sub.pendingPayloads = [];
    const list = subscriptions[eventType];
    if (!list) return;
    const idx = list.indexOf(sub);
    if (idx >= 0) list.splice(idx, 1);
    if (list.length === 0) delete subscriptions[eventType];
  }

  function emit(eventType: string, payload: unknown): void {
    const list = subscriptions[eventType];
    if (!list || list.length === 0) return;
    // Snapshot: a subscriber disposing itself during flush can reorder the
    // live list.
    for (const sub of [...list]) {
      sub.pendingPayloads.push(payload);
      if (!sub.flushTimer) {
        sub.flushTimer = setTimeout(() => flush(sub), BATCH_WINDOW_MS);
      }
    }
  }

  function flush(sub: Subscription): void {
    const payloads = sub.pendingPayloads;
    sub.pendingPayloads = [];
    sub.flushTimer = null;
    if (payloads.length === 0) return;
    try {
      sub.handler(payloads);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      log.error(`[${sub.pluginId}] event handler threw: ${err.message}`);
    }
  }

  function disposeAllForPlugin(pluginId: string): void {
    for (const eventType of Object.keys(subscriptions)) {
      const list = subscriptions[eventType];
      // Clear pending timer/payloads on removed subs so they don't fire late.
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].pluginId === pluginId) {
          const sub = list[i];
          if (sub.flushTimer) {
            clearTimeout(sub.flushTimer);
            sub.flushTimer = null;
          }
          sub.pendingPayloads = [];
          list.splice(i, 1);
        }
      }
      if (list.length === 0) delete subscriptions[eventType];
    }
  }

  return { subscribe, emit, disposeAllForPlugin };
}
