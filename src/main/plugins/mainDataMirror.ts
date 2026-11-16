// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-side mirror for renderer-owned plugin data keys. Symmetric with the
// renderer's PerPluginDataStore mirror for main-owned keys. When a main-side
// plugin calls data.on("plugin:<id>/<key>", cb) and the key lives in the
// renderer registry, this mirror opens a cross-process subscription via the
// plugin channel's rdata-subscribe verb.
//
// Per-caller isolation: each (callerId, fullKey) pair gets its own channel
// subscription. Multiple on() calls from the SAME caller on the SAME key
// share one subscription (refcounted within that caller). Cross-plugin
// sharing is deliberately avoided — it made ownership uncheckable and
// caused lifecycle leaks when one plugin deactivated while another still
// held a reference. Terminal signal (rdata-sub-end) fires onEnd handlers
// with a reason string, distinct from "the value became undefined".
//
// Renderer unavailability: the mirror sends rdata-subscribe via broadcast.
// If the renderer is not loaded, mid-reload, or gone, the message is
// silently dropped by Electron (no listener). Subscribers see the key as
// not-exposed until the renderer comes up and the subscription is re-driven.
// No throw into plugin code.

import { compositeKey } from "@shared/plugins/compositeKey";
import log from "electron-log";

import type { DataSubscription } from "@lore-vcs/desktop-plugins-sdk";

// Cached mirror entry for a renderer-owned key, scoped to a single caller.
interface MirrorEntry {
  value: unknown;
  exposed: boolean;
  // Main-side subscriber callbacks for this (caller, key) pair.
  cbs: Array<(value: unknown) => void>;
  // onEnd handlers registered via DataSubscription.onEnd().
  endHandlers: Array<(reason: string) => void>;
  // Channel subscription id sent to the renderer.
  subId: string;
  // Whether the channel has been terminated by rdata-sub-end.
  ended: boolean;
  // The fullKey this mirror tracks (needed for redrive).
  fullKey: string;
  // The subscribing plugin id (needed for envelope identity on sends).
  callerId: string;
}

// How long a one-shot get waits for a renderer reply before resolving
// undefined. Mirrors the renderer-side DATA_GET_TIMEOUT_MS.
const DATA_GET_TIMEOUT_MS = 10_000;

let nextSubId = 0;

export type SendChannelMessage = (
  callerId: string,
  message:
    | { kind: "rdata-subscribe"; subId: string; key: string }
    | { kind: "rdata-unsubscribe"; subId: string }
    | { kind: "rdata-get"; callId: string; key: string }
) => void;

// Identifies a mirror entry by (callerId, fullKey) pair.
function mirrorKey(callerId: string, fullKey: string): string {
  return compositeKey(callerId, fullKey);
}

export interface MainDataMirror {
  // Subscribe to a renderer-owned key. callerId identifies the subscribing
  // plugin for per-caller isolation and bulk teardown. Returns a
  // DataSubscription with onEnd support. Replay-1: if the mirror already
  // has a value, cb fires immediately. Otherwise cb fires when the first
  // rdata-sub-next arrives.
  on(
    callerId: string,
    fullKey: string,
    cb: (value: unknown) => void
  ): DataSubscription;
  // One-shot read. callerId identifies the requesting plugin for envelope
  // identity. Returns a promise that resolves with the current value.
  get(callerId: string, fullKey: string): Promise<unknown>;
  // Called by the channel message handler when the renderer sends
  // rdata-sub-next. callerId is the envelope's pluginId — validated
  // against the mirror's recorded owner to prevent cross-plugin forgery.
  handleSubNext(callerId: string, subId: string, value: unknown): void;
  // Called when the renderer sends rdata-sub-end.
  handleSubEnd(callerId: string, subId: string, reason: string): void;
  // Called when the renderer replies to rdata-get.
  handleGetReply(
    callerId: string,
    callId: string,
    value: unknown,
    exposed: boolean
  ): void;
  // Re-send all outstanding rdata-subscribe messages. Called when the
  // renderer signals readiness (e.g. after PLUGIN_ACTIVATED_ACK) so
  // subscriptions opened before the renderer loaded are re-driven.
  redrive(): void;
  // Tear down all subscriptions for a specific caller plugin.
  disposeForPlugin(callerPluginId: string): void;
  // Tear down everything.
  dispose(): void;
}

export function createMainDataMirror(opts: {
  sendChannelMessage: SendChannelMessage;
}): MainDataMirror {
  const { sendChannelMessage } = opts;

  // Mirror entries keyed by composite (callerId\0fullKey).
  const mirrors: Record<string, MirrorEntry> = Object.create(null);
  // Reverse lookup: subId → composite mirror key.
  const subIdToMirrorKey: Record<string, string> = Object.create(null);
  // Per-caller-plugin index: callerPluginId → Set<composite mirror key> for bulk teardown.
  const callerKeys: Record<string, Set<string>> = Object.create(null);
  // Per-caller-plugin per-key callback tracking for targeted teardown.
  const callerCbs: Record<
    string,
    Record<string, Array<(value: unknown) => void>>
  > = Object.create(null);

  // Pending one-shot get requests: callId → { resolve, timer }.
  const pendingGets: Record<
    string,
    { resolve: (v: unknown) => void; timer: ReturnType<typeof setTimeout> }
  > = Object.create(null);
  // Ownership index for pending gets: callId → callerId. Used to validate
  // that rdata-get-reply comes from the plugin that issued the get.
  const pendingGetCallers: Record<string, string> = Object.create(null);
  let nextGetId = 0;

  // Settles a pending get() and clears its timeout timer. All four
  // settle paths (reply, timeout, send-failure, dispose) funnel through
  // here so the timer is always cleared and the entry is always removed.
  function settlePendingGet(callId: string, value: unknown): void {
    const entry = pendingGets[callId];
    if (!entry) return;
    clearTimeout(entry.timer);
    delete pendingGets[callId];
    delete pendingGetCallers[callId];
    entry.resolve(value);
  }

  function getOrCreateMirror(callerId: string, fullKey: string): MirrorEntry {
    const mk = mirrorKey(callerId, fullKey);
    let mirror = mirrors[mk];
    if (!mirror) {
      const subId = `rdsub-${callerId}-${nextSubId++}`;
      mirror = {
        value: undefined,
        exposed: false,
        cbs: [],
        endHandlers: [],
        subId,
        ended: false,
        fullKey,
        callerId,
      };
      mirrors[mk] = mirror;
      subIdToMirrorKey[subId] = mk;
      try {
        sendChannelMessage(callerId, {
          kind: "rdata-subscribe",
          subId,
          key: fullKey,
        });
      } catch (err) {
        // Renderer unavailable — subscription will be re-driven when the
        // renderer comes up. Subscriber sees the key as not-exposed until then.
        log.debug(
          `[mainDataMirror] rdata-subscribe send failed: ${(err as Error).message}`
        );
      }
    }
    return mirror;
  }

  // Remove a callback from the caller indices. Idempotent.
  function removeFromCallerIndex(
    callerId: string,
    fullKey: string,
    cb: (value: unknown) => void
  ): void {
    const cbMap = callerCbs[callerId];
    if (cbMap) {
      const arr = cbMap[fullKey];
      if (arr) {
        const idx = arr.indexOf(cb);
        if (idx >= 0) arr.splice(idx, 1);
        if (arr.length === 0) delete cbMap[fullKey];
      }
      if (Object.keys(cbMap).length === 0) delete callerCbs[callerId];
    }
  }

  // Tear down a mirror entry and its channel subscription.
  function teardownMirror(mk: string, mirror: MirrorEntry): void {
    if (!mirror.ended) {
      try {
        sendChannelMessage(mirror.callerId, {
          kind: "rdata-unsubscribe",
          subId: mirror.subId,
        });
      } catch {
        // Renderer may be gone — benign.
      }
    }
    delete subIdToMirrorKey[mirror.subId];
    delete mirrors[mk];
  }

  return {
    on(
      callerId: string,
      fullKey: string,
      cb: (value: unknown) => void
    ): DataSubscription {
      const mk = mirrorKey(callerId, fullKey);
      const mirror = getOrCreateMirror(callerId, fullKey);
      mirror.cbs.push(cb);

      // Track in caller indices for disposeForPlugin.
      const keys = (callerKeys[callerId] ??= new Set());
      keys.add(mk);
      const cbMap = (callerCbs[callerId] ??= Object.create(null) as Record<
        string,
        Array<(value: unknown) => void>
      >);
      const cbArr = (cbMap[fullKey] ??= []);
      cbArr.push(cb);

      // Replay-1: if we already have a value, deliver immediately.
      if (mirror.exposed) {
        try {
          cb(mirror.value);
        } catch {
          // Subscriber's problem.
        }
      }

      let disposed = false;
      // Per-subscription onEnd handlers. These fire only on source
      // termination, not on normal dispose().
      const localEndHandlers: Array<(reason: string) => void> = [];

      return {
        dispose(): void {
          if (disposed) return;
          disposed = true;
          // Remove local onEnd handlers from the mirror's list.
          for (const h of localEndHandlers) {
            const idx = mirror.endHandlers.indexOf(h);
            if (idx >= 0) mirror.endHandlers.splice(idx, 1);
          }
          localEndHandlers.length = 0;

          const m = mirrors[mk];
          if (!m) return;
          const idx = m.cbs.indexOf(cb);
          if (idx >= 0) m.cbs.splice(idx, 1);
          removeFromCallerIndex(callerId, fullKey, cb);
          // Last subscriber — tear down the channel subscription.
          if (m.cbs.length === 0) {
            teardownMirror(mk, m);
            // Clean up callerKeys entry for this mirror key.
            const ks = callerKeys[callerId];
            if (ks) {
              ks.delete(mk);
              if (ks.size === 0) delete callerKeys[callerId];
            }
          }
        },
        onEnd(handler: (reason: string) => void) {
          // Safe to call after dispose — no-op registration.
          if (disposed) {
            // eslint-disable-next-line @typescript-eslint/no-empty-function
            return { dispose() {} };
          }
          mirror.endHandlers.push(handler);
          localEndHandlers.push(handler);
          let endDisposed = false;
          return {
            dispose() {
              if (endDisposed) return;
              endDisposed = true;
              const idx = mirror.endHandlers.indexOf(handler);
              if (idx >= 0) mirror.endHandlers.splice(idx, 1);
              const lIdx = localEndHandlers.indexOf(handler);
              if (lIdx >= 0) localEndHandlers.splice(lIdx, 1);
            },
          };
        },
      };
    },

    get(callerId: string, fullKey: string): Promise<unknown> {
      // Per-caller: consult only this caller's own mirror. Cross-caller
      // cache sharing is avoided for the same reason on() is per-caller —
      // it makes ownership uncheckable, can serve a value the requesting
      // plugin never subscribed to at another subscription's freshness,
      // and can serve it from a source that has since deactivated. The
      // cost is one extra round trip when the caller holds no mirror of
      // its own; the round trip carries the caller's own identity and its
      // reply is ownership-checked by handleGetReply.
      const existing = mirrors[mirrorKey(callerId, fullKey)];
      if (existing?.exposed) {
        return Promise.resolve(existing.value);
      }

      // Send a one-shot get to the renderer.
      const callId = `rget-${callerId}-${nextGetId++}`;
      pendingGetCallers[callId] = callerId;
      return new Promise<unknown>((resolve) => {
        const timer = setTimeout(() => {
          // Resolve with undefined, not reject — never throw into plugin code.
          settlePendingGet(callId, undefined);
        }, DATA_GET_TIMEOUT_MS);
        pendingGets[callId] = { resolve, timer };
        try {
          sendChannelMessage(callerId, {
            kind: "rdata-get",
            callId,
            key: fullKey,
          });
        } catch {
          // Renderer unavailable — resolve with undefined (not-exposed).
          settlePendingGet(callId, undefined);
        }
      });
    },

    handleSubNext(callerId: string, subId: string, value: unknown): void {
      const mk = subIdToMirrorKey[subId];
      if (!mk) return;
      const mirror = mirrors[mk];
      if (!mirror || mirror.ended) return;
      // Ownership check: the envelope's pluginId must match the caller
      // that opened this subscription. A mismatch is either a bug or a
      // cross-plugin forgery attempt.
      if (mirror.callerId !== callerId) {
        log.warn(
          `[mainDataMirror] rdata-sub-next ownership mismatch: subId=${subId} owned by ${mirror.callerId}, received from ${callerId} — dropped`
        );
        return;
      }
      mirror.value = value;
      mirror.exposed = true;
      for (const cb of [...mirror.cbs]) {
        try {
          cb(value);
        } catch {
          // Subscriber's problem.
        }
      }
    },

    handleSubEnd(callerId: string, subId: string, reason: string): void {
      const mk = subIdToMirrorKey[subId];
      if (!mk) return;
      const mirror = mirrors[mk];
      if (!mirror) return;
      // Ownership check: same as handleSubNext.
      if (mirror.callerId !== callerId) {
        log.warn(
          `[mainDataMirror] rdata-sub-end ownership mismatch: subId=${subId} owned by ${mirror.callerId}, received from ${callerId} — dropped`
        );
        return;
      }
      mirror.ended = true;
      mirror.exposed = false;
      mirror.value = undefined;
      // Fire onEnd handlers — distinct from "value became undefined".
      for (const handler of [...mirror.endHandlers]) {
        try {
          handler(reason);
        } catch {
          // Subscriber's problem.
        }
      }
      // Clean up — don't send rdata-unsubscribe since the renderer already ended it.
      delete subIdToMirrorKey[subId];
      delete mirrors[mk];
    },

    handleGetReply(
      callerId: string,
      callId: string,
      value: unknown,
      exposed: boolean
    ): void {
      const pending = pendingGets[callId];
      if (!pending) return;
      // Ownership check: the callId must have been issued by this caller.
      const expectedCaller = pendingGetCallers[callId];
      if (expectedCaller !== callerId) {
        log.warn(
          `[mainDataMirror] rdata-get-reply ownership mismatch: callId=${callId} issued by ${expectedCaller ?? "unknown"}, received from ${callerId} — dropped`
        );
        return;
      }
      settlePendingGet(callId, exposed ? value : undefined);
    },

    redrive(): void {
      for (const mk of Object.keys(mirrors)) {
        const mirror = mirrors[mk];
        if (mirror.ended) continue;
        try {
          sendChannelMessage(mirror.callerId, {
            kind: "rdata-subscribe",
            subId: mirror.subId,
            key: mirror.fullKey,
          });
        } catch {
          // Renderer still unavailable — benign.
        }
      }
    },

    disposeForPlugin(callerPluginId: string): void {
      const mks = callerKeys[callerPluginId];
      if (!mks) return;
      const cbMap = callerCbs[callerPluginId];
      // Snapshot: iteration may mutate the set via teardownMirror.
      for (const mk of [...mks]) {
        const mirror = mirrors[mk];
        if (!mirror) continue;
        // Remove this caller's callbacks from the mirror.
        const pluginCbsForKey = cbMap?.[mirror.fullKey];
        if (pluginCbsForKey) {
          for (const cb of pluginCbsForKey) {
            const idx = mirror.cbs.indexOf(cb);
            if (idx >= 0) mirror.cbs.splice(idx, 1);
          }
        }
        // Fire onEnd handlers — the caller's plugin is deactivating.
        for (const handler of [...mirror.endHandlers]) {
          try {
            handler(
              `[${callerPluginId}] plugin deactivated — mirror subscription removed`
            );
          } catch {
            // Subscriber's problem.
          }
        }
        mirror.endHandlers.length = 0;
        // Per-caller isolation: each mirror is owned by one caller, so
        // if we removed all of this caller's cbs the mirror is empty.
        if (mirror.cbs.length === 0) {
          teardownMirror(mk, mirror);
        }
      }
      delete callerKeys[callerPluginId];
      delete callerCbs[callerPluginId];
    },

    dispose(): void {
      for (const mk of Object.keys(mirrors)) {
        const mirror = mirrors[mk];
        if (!mirror.ended) {
          try {
            sendChannelMessage(mirror.callerId, {
              kind: "rdata-unsubscribe",
              subId: mirror.subId,
            });
          } catch {
            // Benign.
          }
        }
        delete subIdToMirrorKey[mirror.subId];
        delete mirrors[mk];
      }
      for (const callId of Object.keys(pendingGets)) {
        settlePendingGet(callId, undefined);
      }
      for (const id of Object.keys(callerKeys)) {
        delete callerKeys[id];
      }
      for (const id of Object.keys(callerCbs)) {
        delete callerCbs[id];
      }
    },
  };
}
