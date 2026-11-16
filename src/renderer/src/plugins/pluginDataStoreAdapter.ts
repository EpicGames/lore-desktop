// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-plugin data store adapter. Each plugin gets its own store instance
// bound to its id and access gate, so foreign-key reads are gated locally
// (closes the renderer-side authorization bypass).
//
// Main-owned keys are mirrored via the plugin channel's data-subscribe /
// data-sub-next / data-sub-end verbs. The mirror keeps a local
// cache so useSyncExternalStore's getSnapshot stays synchronous and
// referentially stable. Channel subscriptions are refcounted: N mounted
// components on one key share one channel subscription, torn down on the
// last unmount.

import { GrantDenied } from "@lore-vcs/desktop-plugins-sdk";
import { compositeKey } from "@shared/plugins/compositeKey";
import { NOT_EXPOSED } from "@shared/plugins/createDataKeyStore";
import { resolveDataKey } from "@shared/plugins/resolveDataKey";

import type { PluginDataRegistry } from "./pluginDataRegistry";
import type { DataHandle, Disposable } from "@lore-vcs/desktop-plugins-sdk";
import type { PluginDataStore } from "@lore-vcs/desktop-plugins-sdk/internal";
import type { AccessGate } from "@shared/plugins/accessGate";

// Callback for sending a channel message to main (data-subscribe /
// data-unsubscribe / data-get). Injected so the adapter has no direct IPC
// dependency.
export type SendChannelMessage = (
  message:
    | { kind: "data-subscribe"; subId: string; key: string }
    | { kind: "data-unsubscribe"; subId: string }
    | { kind: "data-get"; callId: string; key: string }
) => void;

// Cached mirror entry for a main-owned key. Holds the latest value from
// data-sub-next and the refcount of local subscribers.
interface MirrorEntry {
  // Cached result object — replaced on each data-sub-next so
  // useSyncExternalStore sees a new reference and re-renders.
  cachedResult: { exposed: boolean; value: unknown };
  // Local subscriber callbacks (the onStoreChange from useSyncExternalStore).
  subscribers: Array<() => void>;
  // Channel subscription id sent to main.
  subId: string;
  // Whether the channel has been terminated by data-sub-end.
  ended: boolean;
}

let nextSubId = 0;
let nextGetId = 0;

// data-get requests that haven't received a reply yet time out after this
// interval. Prevents a lost reply from hanging a plugin's getAsync() forever.
// Exported so HtmlMountAdapter can reuse the same bound for bridge-wait.
export const DATA_GET_TIMEOUT_MS = 10_000;

export interface PerPluginDataStore extends PluginDataStore {
  trackHandle(key: string, handle: DataHandle<unknown>): void;
  // Called by the channel message handler when main sends data-sub-next.
  handleDataSubNext(subId: string, value: unknown): void;
  // Called by the channel message handler when main sends data-sub-end.
  handleDataSubEnd(subId: string, reason: string): void;
  // One-shot cross-process read of a plugin-owned key. Sends data-get and
  // resolves on the matching data-next. Unlike get(), this WAKES a dormant
  // owner because the main side's handleDataGet calls wakePlugin.
  getAsync(
    pluginId: string,
    key: string
  ): Promise<{ exposed: boolean; value: unknown }>;
  // Called by the runtime when main replies with data-next.
  handleDataNext(callId: string, value: unknown, exposed: boolean): void;
  // Called by the runtime when main sends call-error for a pending data-get.
  // Rejects the promise — the "in-flight get rejects" arm.
  handleDataError(callId: string, error: string): void;
  // Registers a termination handler for (pluginId, key). Fires when the
  // owning plugin deactivates — from the local registry's end signal for
  // renderer-owned keys, or from main's data-sub-end for main-owned keys.
  // Distinct from "the value became undefined". Returns a Disposable that
  // deregisters the handler.
  onKeyEnd(
    pluginId: string,
    key: string,
    handler: (reason: string) => void
  ): Disposable;
  dispose(): void;
}

// Creates a per-plugin store bound to the calling plugin's id and gate.
// Foreign renderer-owned keys are gated locally; main-owned keys are
// mirrored via the channel.
export function createPerPluginDataStore(opts: {
  callerPluginId: string;
  getGate: () => AccessGate | null;
  registry: PluginDataRegistry;
  sendChannelMessage: SendChannelMessage;
}): PerPluginDataStore {
  const { callerPluginId, getGate, registry, sendChannelMessage } = opts;

  // Handle tracking for own-key set(). Null-prototype: keys are user-controlled.
  const handles: Record<string, DataHandle<unknown>> = Object.create(null);

  // Mirror entries for main-owned keys, keyed by composite "targetId\0localKey".
  const mirrors: Record<string, MirrorEntry> = Object.create(null);
  // Reverse lookup: subId → composite key, for data-sub-next/data-sub-end routing.
  const subIdToKey: Record<string, string> = Object.create(null);

  // In-flight getAsync() requests awaiting a data-next or call-error reply.
  // Null-prototype: call ids contain user-controlled plugin ids.
  const pendingGets: Record<
    string,
    {
      resolve: (result: { exposed: boolean; value: unknown }) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  > = Object.create(null);

  // End-signal handlers keyed by composite "pluginId\0key". Fired when the
  // owning plugin deactivates — from the local registry's end signal
  // (renderer-owned keys) or from main's data-sub-end (main-owned keys).
  // Null-prototype: keys are user-controlled.
  const endHandlers: Record<
    string,
    Array<(reason: string) => void>
  > = Object.create(null);

  // Settles a pending getAsync() and clears its timeout timer. All four
  // settle paths (reply, error, timeout, dispose) funnel through here so
  // the timer is always cleared and the entry is always removed.
  function settlePendingGet(
    callId: string,
    result: { exposed: boolean; value: unknown }
  ): void {
    const entry = pendingGets[callId];
    if (!entry) return;
    clearTimeout(entry.timer);
    delete pendingGets[callId];
    entry.resolve(result);
  }

  // Returns true if the caller is allowed to read the given (targetId, localKey).
  // Own keys are always allowed. Foreign keys must pass the gate.
  // On denial, logs through the gate's onDenial hook and returns false.
  // The gate is resolved lazily via getGate() so the store survives gate
  // upgrades (manifest → announced) without recreation.
  function isReadAllowed(targetId: string, localKey: string): boolean {
    if (targetId === callerPluginId) return true;
    const gate = getGate();
    // No resolvable gate — the plugin has no grants, deny.
    if (!gate) return false;
    try {
      gate.check("data", `plugin:${targetId}/${localKey}`);
      return true;
    } catch (e) {
      // GrantDenied is the expected denial — swallow it so the caller
      // gets NOT_EXPOSED instead of a throw into React render.
      if (e instanceof GrantDenied) return false;
      // Unexpected error — still don't throw into render, but re-log.
      return false;
    }
  }

  // Fires all registered end handlers for a composite key, then clears
  // them. Snapshot + try/catch so one bad handler cannot block siblings.
  function fireEndHandlers(ck: string, reason: string): void {
    const handlers = endHandlers[ck];
    if (!handlers || handlers.length === 0) return;
    const snapshot = [...handlers];
    handlers.length = 0;
    delete endHandlers[ck];
    for (const h of snapshot) {
      try {
        h(reason);
      } catch {
        // Handler's problem; one bad handler must not block siblings.
      }
    }
  }

  return {
    get(pluginId: string, key: string) {
      if (!isReadAllowed(pluginId, key)) {
        return NOT_EXPOSED;
      }
      // Three-tier resolution, matching getAsync:
      //   1. Mirror exposed — freshest cross-process value wins.
      //   2. Local registry — renderer-owned keys live here; also the
      //      landing spot for a dual-parked key exposed locally.
      //   3. Implicit — registry.get returns its frozen NOT_EXPOSED
      //      singleton for absent keys, which is the correct fallback.
      // Mirror existence alone is not sufficient: dual-park creates a
      // NOT_EXPOSED mirror entry at subscribe time, so a later local
      // expose() must be reachable via tier 2.
      const ck = compositeKey(pluginId, key);
      const mirror = mirrors[ck];
      if (mirror && mirror.cachedResult.exposed) return mirror.cachedResult;
      return registry.get(pluginId, key);
    },

    subscribe(
      pluginId: string,
      key: string,
      onStoreChange: () => void
    ): () => void {
      if (!isReadAllowed(pluginId, key)) {
        // Denied — return a no-op unsubscribe. The caller sees NOT_EXPOSED
        // from get() and never receives updates.
        return () => {};
      }

      // Route through the shared resolver. The store receives
      // pre-resolved (owner, localKey) from callers, so we reconstruct
      // the full key for the resolver.
      const fullKey = `plugin:${pluginId}/${key}`;
      const r = resolveDataKey({
        callerId: callerPluginId,
        key: fullKey,
        op: "on",
        // The store handles only plugin keys — host keys never reach here.
        isHostKey: () => false,
        checkGrant: () => isReadAllowed(pluginId, key),
        isLocallyExposed: (owner, localKey) =>
          registry.get(owner, localKey).exposed,
      });

      if (!r.granted) {
        return () => {};
      }

      // "local" — the key is already exposed in the renderer registry.
      if (r.process === "local") {
        const disposable = registry.on(pluginId, key, onStoreChange);
        // Route the registry's end signal to our onKeyEnd handlers.
        const ck = compositeKey(pluginId, key);
        const endSub = disposable.onEnd((reason) => {
          fireEndHandlers(ck, reason);
        });
        return () => {
          endSub.dispose();
          disposable.dispose();
        };
      }

      // `on` no longer picks a side, so there is no wrong side
      // to pick. When the key is not locally exposed we DUAL-PARK: register
      // in the local registry (parked subscriber) AND open the channel
      // mirror. Whichever side exposes first delivers. Only one side can
      // ever expose, so there is no double delivery.
      // The returned unsubscribe tears down BOTH.

      // --- local registry park ---
      const registryDisposable = registry.on(pluginId, key, onStoreChange);
      // Route the registry's end signal to our onKeyEnd handlers.
      const ck = compositeKey(pluginId, key);
      const registryEndSub = registryDisposable.onEnd((reason) => {
        fireEndHandlers(ck, reason);
      });

      // --- channel mirror ---
      let mirror = mirrors[ck];

      if (!mirror) {
        const subId = `dsub-${callerPluginId}-${nextSubId++}`;
        mirror = {
          cachedResult: NOT_EXPOSED as { exposed: boolean; value: unknown },
          subscribers: [],
          subId,
          ended: false,
        };
        mirrors[ck] = mirror;
        subIdToKey[subId] = ck;
        sendChannelMessage({ kind: "data-subscribe", subId, key: fullKey });
      }

      mirror.subscribers.push(onStoreChange);

      return () => {
        // Tear down the local registry park.
        registryEndSub.dispose();
        registryDisposable.dispose();

        // Tear down the channel mirror side.
        // Guard: mirror may have been disposed by handleDataSubEnd or
        // store dispose() between the subscribe and unsubscribe calls.
        const m = mirrors[ck];
        if (!m) return;
        const idx = m.subscribers.indexOf(onStoreChange);
        if (idx >= 0) m.subscribers.splice(idx, 1);
        // Last subscriber — tear down the channel subscription.
        if (m.subscribers.length === 0) {
          sendChannelMessage({ kind: "data-unsubscribe", subId: m.subId });
          delete subIdToKey[m.subId];
          delete mirrors[ck];
        }
      };
    },

    set(pluginId: string, key: string, value: unknown): void {
      const handle = handles[key];
      if (handle) {
        handle.set(value);
        return;
      }
      // No handle: either the key is main-owned (expose() runs in the
      // main process, so no handle exists here) or expose() hasn't been
      // called yet. Either way the write is a no-op — surface it in dev
      // so plugin authors discover the mistake immediately.
      if (import.meta.env.DEV) {
        console.warn(
          `[pluginData] set("${key}") by plugin "${pluginId}" ignored: ` +
            `no handle registered. The key is either main-owned (not ` +
            `writable from the renderer) or expose() has not been called.`
        );
      }
    },

    trackHandle(key: string, handle: DataHandle<unknown>): void {
      handles[key] = handle;
    },

    handleDataSubNext(subId: string, value: unknown): void {
      const ck = subIdToKey[subId];
      if (!ck) return;
      const mirror = mirrors[ck];
      if (!mirror || mirror.ended) return;
      mirror.cachedResult = { exposed: true, value };
      // Notify all local subscribers so useSyncExternalStore re-renders.
      for (const cb of [...mirror.subscribers]) {
        try {
          cb();
        } catch {
          // Subscriber's problem.
        }
      }
    },

    handleDataSubEnd(subId: string, reason: string): void {
      const ck = subIdToKey[subId];
      if (!ck) return;
      const mirror = mirrors[ck];
      if (!mirror) return;
      // Revert to NOT_EXPOSED — the source went away.
      mirror.ended = true;
      mirror.cachedResult = NOT_EXPOSED as { exposed: boolean; value: unknown };
      // Fire end-signal handlers BEFORE notifying change subscribers —
      // matches createDataKeyStore.removeKey ordering.
      fireEndHandlers(ck, reason);
      // Notify change subscribers so they see the revert.
      for (const cb of [...mirror.subscribers]) {
        try {
          cb();
        } catch {
          // Subscriber's problem.
        }
      }
      // Clean up — don't send data-unsubscribe since main already ended it.
      delete subIdToKey[subId];
      delete mirrors[ck];
    },

    getAsync(
      pluginId: string,
      key: string
    ): Promise<{ exposed: boolean; value: unknown }> {
      if (!isReadAllowed(pluginId, key)) {
        // Denial is indistinguishable from absence.
        return Promise.resolve(NOT_EXPOSED);
      }

      // Three-tier resolution, checked in order:
      //   1. Mirror cache — freshest cross-process value from data-sub-next.
      //   2. Local renderer registry — renderer-owned keys live here and
      //      never appear in the mirror.
      //   3. Remote round trip — sends data-get to main, which wakes a
      //      dormant owner.
      // A NOT_EXPOSED result from tiers 1 AND 2 must still fall through to
      // tier 3 because that is the dormant case that needs the wake.
      const ck = compositeKey(pluginId, key);
      const mirror = mirrors[ck];
      if (mirror && mirror.cachedResult.exposed) {
        return Promise.resolve(mirror.cachedResult);
      }

      const localResult = registry.get(pluginId, key);
      if (localResult.exposed) {
        return Promise.resolve(localResult);
      }

      const callId = `dget-${callerPluginId}-${nextGetId++}`;
      const fullKey = `plugin:${pluginId}/${key}`;

      return new Promise<{ exposed: boolean; value: unknown }>((resolve) => {
        const timer = setTimeout(() => {
          // Lost reply — resolve NOT_EXPOSED (never throw into plugin code).
          delete pendingGets[callId];
          resolve(NOT_EXPOSED);
        }, DATA_GET_TIMEOUT_MS);

        pendingGets[callId] = { resolve, timer };
        sendChannelMessage({ kind: "data-get", callId, key: fullKey });
      });
    },

    handleDataNext(callId: string, value: unknown, exposed: boolean): void {
      // No-op for unknown call ids — the runtime broadcasts to every store.
      settlePendingGet(callId, { exposed, value });
    },

    handleDataError(callId: string, _error: string): void {
      // No-op for unknown call ids — the runtime broadcasts to every store,
      // and call-error is also used by rendererBridge for command call ids.
      // Membership in pendingGets is the reliable ownership test.
      settlePendingGet(callId, NOT_EXPOSED);
    },

    onKeyEnd(
      pluginId: string,
      key: string,
      handler: (reason: string) => void
    ): Disposable {
      const ck = compositeKey(pluginId, key);
      const arr = (endHandlers[ck] ??= []);
      arr.push(handler);
      let disposed = false;
      return {
        dispose() {
          if (disposed) return;
          disposed = true;
          const handlers = endHandlers[ck];
          if (!handlers) return;
          const idx = handlers.indexOf(handler);
          if (idx >= 0) handlers.splice(idx, 1);
          if (handlers.length === 0) delete endHandlers[ck];
        },
      };
    },

    dispose(): void {
      // Settle all outstanding getAsync() promises so a disposed store
      // leaves no dangling promises or live timers.
      for (const callId of Object.keys(pendingGets)) {
        settlePendingGet(callId, NOT_EXPOSED);
      }
      // Tear down all mirror channel subscriptions.
      for (const ck of Object.keys(mirrors)) {
        const mirror = mirrors[ck];
        if (!mirror.ended) {
          sendChannelMessage({ kind: "data-unsubscribe", subId: mirror.subId });
        }
        delete subIdToKey[mirror.subId];
        delete mirrors[ck];
      }
      // Clear handle tracking.
      for (const k of Object.keys(handles)) {
        delete handles[k];
      }
      // Clear all registered end handlers.
      for (const ck of Object.keys(endHandlers)) {
        delete endHandlers[ck];
      }
    },
  };
}
