// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared key-entry / subscriber / end-handler core consumed by BOTH
// src/main/plugins/pluginDataRegistry.ts and
// src/renderer/src/plugins/pluginDataRegistry.ts.
//
// Exists because the termination signal (onEnd) had been made a property of
// one registry instead of a property of the data plane. This module extracts
// the entire data-plane
// core so both processes share one implementation.
//
// `isDev` is injected as the sole per-process difference: the main process
// checks `process.env.NODE_ENV` against an allowlist, while the renderer
// uses `import.meta.env.DEV`. Each binding supplies its own predicate.
//
// Design choices:
// - `get` returns a cached result object per key (referentially stable) and
//   a frozen NOT_EXPOSED singleton for absent keys, so callers never see a
//   new reference unless the value actually changed.
// - `set` after `dispose` is silently ignored — a plugin may fire async work
//   that calls set after teardown; throwing would surface as an unhandled
//   error in plugin code that can't meaningfully recover.
// - Duplicate `expose` of the same (pluginId, key) is a dev-time error that
//   captures both call-site stacks. In production the first registration
//   wins; a console.error is emitted and an inert handle is returned.

import { compositeKey, compositeKeyPrefix } from "./compositeKey";

import type {
  DataHandle,
  DataSubscription,
  Disposable,
} from "@lore-vcs/desktop-plugins-sdk";

export interface DataKeyStore {
  expose<V>(pluginId: string, key: string, initial: V): DataHandle<V>;
  get(pluginId: string, key: string): { exposed: boolean; value: unknown };
  on(
    pluginId: string,
    key: string,
    cb: (value: unknown) => void
  ): DataSubscription;
  disposePlugin(pluginId: string): void;
}

interface KeyEntry {
  value: unknown;
  // Cached result object for `get` — replaced only on value change or dispose.
  cachedResult: { exposed: boolean; value: unknown };
  cbs: Array<(value: unknown) => void>;
  // onEnd handlers registered via DataSubscription.onEnd(). Fired when the
  // owning plugin deactivates — a distinct signal from "value became undefined".
  endHandlers: Array<(reason: string) => void>;
  // Stack trace captured at the expose() call site, for duplicate-expose diagnostics.
  exposeStack: string;
}

// Sentinel shared across all `get` calls for non-exposed keys, across BOTH
// processes' registries and the renderer store adapter. Single identity means
// callers never see a new reference unless the value actually changed.
export const NOT_EXPOSED: Readonly<{ exposed: false; value: undefined }> =
  Object.freeze({ exposed: false, value: undefined });

export function createDataKeyStore(opts: {
  isDev: () => boolean;
}): DataKeyStore {
  // All maps use null-prototype objects — keys are user-controlled strings.
  const entries: Record<string, KeyEntry> = Object.create(null);
  // Track which raw keys belong to each plugin for disposePlugin.
  const pluginKeys: Record<string, Record<string, true>> = Object.create(null);
  // Subscribers registered via on() before the key is exposed. Adopted into
  // entry.cbs when expose() creates the entry, then cleared. Cleared on
  // handle.dispose() / disposePlugin() — parked subscribers do NOT survive
  // explicit teardown, preventing stale callbacks from resurrecting on
  // re-expose.
  const parkedSubs: Record<
    string,
    Array<(value: unknown) => void>
  > = Object.create(null);
  // Parked onEnd handlers, parallel to parkedSubs. Adopted into
  // entry.endHandlers when expose() creates the entry.
  const parkedEndHandlers: Record<
    string,
    Array<(reason: string) => void>
  > = Object.create(null);

  let flushScheduled = false;
  // Composite keys with pending subscriber notifications.
  const pendingKeys: Record<string, true> = Object.create(null);

  function flushPending(): void {
    flushScheduled = false;
    for (const ck of Object.keys(pendingKeys)) {
      delete pendingKeys[ck];
      const entry = entries[ck];
      if (!entry || entry.cbs.length === 0) continue;
      const val = entry.value;
      // Snapshot so a dispose() inside a callback doesn't corrupt iteration.
      for (const cb of [...entry.cbs]) {
        try {
          cb(val);
        } catch {
          // Subscriber's problem; one bad callback must not block siblings.
        }
      }
    }
  }

  function scheduleFlush(): void {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flushPending);
  }

  function removeKey(ck: string, pluginId: string, key: string): void {
    const entry = entries[ck];
    if (!entry) return;
    // Fire onEnd handlers BEFORE clearing subscribers — subscribers need
    // a distinct "source went away" signal, not silent dropout.
    const reason = `[${pluginId}] plugin deactivated — data source removed`;
    for (const handler of [...entry.endHandlers]) {
      try {
        handler(reason);
      } catch {
        // Subscriber's problem; one bad handler must not block siblings.
      }
    }
    entry.endHandlers.length = 0;
    entry.cachedResult = NOT_EXPOSED as { exposed: boolean; value: unknown };
    entry.cbs.length = 0;
    delete entries[ck];
    const pKeys = pluginKeys[pluginId];
    if (pKeys) {
      delete pKeys[key];
      if (Object.keys(pKeys).length === 0) {
        delete pluginKeys[pluginId];
      }
    }
    delete pendingKeys[ck];
    delete parkedSubs[ck];
    delete parkedEndHandlers[ck];
  }

  return {
    expose<V>(pluginId: string, key: string, initial: V): DataHandle<V> {
      const ck = compositeKey(pluginId, key);

      if (entries[ck]) {
        const dupStack = new Error().stack ?? "(unavailable)";
        const origStack = entries[ck].exposeStack;
        const msg =
          `[pluginData] duplicate expose of "${key}" by plugin "${pluginId}".\n` +
          `  Original: ${origStack}\n` +
          `  Duplicate: ${dupStack}`;

        // The dev predicate is injected because it is the one genuine
        // per-process difference; each binding supplies its own.
        if (opts.isDev()) {
          throw new Error(msg);
        }
        console.error(msg);
        return {
          get(): V {
            return entries[ck]?.value as V;
          },
          set() {
            /* no-op: duplicate key */
          },
          dispose() {
            /* no-op: duplicate key */
          },
        };
      }

      const entry: KeyEntry = {
        value: initial,
        cachedResult: { exposed: true, value: initial },
        cbs: [],
        endHandlers: [],
        exposeStack: new Error().stack ?? "(unavailable)",
      };
      entries[ck] = entry;

      // Adopt any subscribers that registered before this key was exposed.
      const parked = parkedSubs[ck];
      if (parked) {
        entry.cbs.push(...parked);
        delete parkedSubs[ck];
        // Adopt parked onEnd handlers into the entry.
        const parkedEnd = parkedEndHandlers[ck];
        if (parkedEnd) {
          entry.endHandlers.push(...parkedEnd);
          delete parkedEndHandlers[ck];
        }
        for (const cb of [...entry.cbs]) {
          try {
            cb(initial);
          } catch {
            // Subscriber's problem; one bad callback must not block siblings.
          }
        }
      }

      let pKeys = pluginKeys[pluginId];
      if (!pKeys) {
        pKeys = Object.create(null) as Record<string, true>;
        pluginKeys[pluginId] = pKeys;
      }
      pKeys[key] = true;

      let disposed = false;

      return {
        get(): V {
          return entry.value as V;
        },
        set(value: V): void {
          if (disposed) return;
          if (value === entry.value) return;
          entry.value = value;
          entry.cachedResult = { exposed: true, value };
          if (entry.cbs.length > 0) {
            pendingKeys[ck] = true;
            scheduleFlush();
          }
        },
        dispose(): void {
          if (disposed) return;
          disposed = true;
          removeKey(ck, pluginId, key);
        },
      };
    },

    get(pluginId: string, key: string): { exposed: boolean; value: unknown } {
      const ck = compositeKey(pluginId, key);
      const entry = entries[ck];
      if (!entry) return NOT_EXPOSED;
      return entry.cachedResult;
    },

    on(
      pluginId: string,
      key: string,
      cb: (value: unknown) => void
    ): DataSubscription {
      const ck = compositeKey(pluginId, key);
      const entry = entries[ck];
      // Every registration (subscriber or onEnd handler) is stored as its own
      // wrapper, never as the caller's function, and removed by that identity.
      // A disposer can therefore only remove its own record: the same cb
      // subscribed again, or subscribed in a later lifetime of the key after
      // removeKey + re-expose, is a different record it cannot match.
      const reg = (value: unknown): void => cb(value);

      if (!entry) {
        // Key not yet exposed — park the subscriber. It will be adopted
        // into entry.cbs when expose() creates the entry, receiving
        // replay-1 at that point. No value exists to replay now.
        const arr = (parkedSubs[ck] ??= []);
        arr.push(reg);
        let subDisposed = false;
        // Parked subscribers track their own onEnd handlers; they are
        // migrated into entry.endHandlers when the key is exposed.
        const localEndHandlers: Array<(reason: string) => void> = [];
        return {
          dispose(): void {
            if (subDisposed) return;
            subDisposed = true;
            const parked = parkedSubs[ck];
            if (parked) {
              const idx = parked.indexOf(reg);
              if (idx >= 0) parked.splice(idx, 1);
              if (parked.length === 0) delete parkedSubs[ck];
            }
            // A promoted parked registration stays independently disposable:
            // expose() moves it from parkedSubs into entry.cbs, so it may be
            // in either place and both are checked.
            const e = entries[ck];
            if (e) {
              const cbIdx = e.cbs.indexOf(reg);
              if (cbIdx >= 0) e.cbs.splice(cbIdx, 1);
              for (const h of localEndHandlers) {
                const hIdx = e.endHandlers.indexOf(h);
                if (hIdx >= 0) e.endHandlers.splice(hIdx, 1);
              }
            }
            // Remove from parked end handlers if still parked.
            for (const h of localEndHandlers) {
              const parkedEnd = parkedEndHandlers[ck];
              if (parkedEnd) {
                const pIdx = parkedEnd.indexOf(h);
                if (pIdx >= 0) parkedEnd.splice(pIdx, 1);
                if (parkedEnd.length === 0) delete parkedEndHandlers[ck];
              }
            }
            localEndHandlers.length = 0;
          },
          onEnd(handler: (reason: string) => void): Disposable {
            // eslint-disable-next-line @typescript-eslint/no-empty-function
            if (subDisposed) return { dispose() {} };
            const endReg = (reason: string): void => handler(reason);
            localEndHandlers.push(endReg);
            // If the entry was created between on() and onEnd(), migrate
            // directly into the entry's endHandlers. Otherwise park it
            // for adoption when expose() runs.
            const e = entries[ck];
            if (e) {
              e.endHandlers.push(endReg);
            } else {
              const arr = (parkedEndHandlers[ck] ??= []);
              arr.push(endReg);
            }
            let endDisposed = false;
            return {
              dispose() {
                if (endDisposed) return;
                endDisposed = true;
                const lIdx = localEndHandlers.indexOf(endReg);
                if (lIdx >= 0) localEndHandlers.splice(lIdx, 1);
                // Remove from parked end handlers if still parked.
                const parkedEnd = parkedEndHandlers[ck];
                if (parkedEnd) {
                  const pIdx = parkedEnd.indexOf(endReg);
                  if (pIdx >= 0) parkedEnd.splice(pIdx, 1);
                  if (parkedEnd.length === 0) delete parkedEndHandlers[ck];
                }
                const e2 = entries[ck];
                if (e2) {
                  const eIdx = e2.endHandlers.indexOf(endReg);
                  if (eIdx >= 0) e2.endHandlers.splice(eIdx, 1);
                }
              },
            };
          },
        };
      }

      entry.cbs.push(reg);

      // Replay-1: immediately invoke with the current value.
      try {
        cb(entry.value);
      } catch {
        // Subscriber's problem.
      }

      let subDisposed = false;
      const localEndHandlers: Array<(reason: string) => void> = [];
      return {
        dispose(): void {
          if (subDisposed) return;
          subDisposed = true;
          // Remove onEnd handlers from the entry.
          for (const h of localEndHandlers) {
            const e = entries[ck];
            if (e) {
              const hIdx = e.endHandlers.indexOf(h);
              if (hIdx >= 0) e.endHandlers.splice(hIdx, 1);
            }
          }
          localEndHandlers.length = 0;
          const arr = entries[ck]?.cbs;
          if (!arr) return;
          const idx = arr.indexOf(reg);
          if (idx >= 0) arr.splice(idx, 1);
          // Transient bookkeeping only: clear pending-flush tracking when
          // no subscribers remain. The entry itself stays alive — the
          // plugin still owns it via its DataHandle.
          if (arr.length === 0) {
            delete pendingKeys[ck];
          }
        },
        onEnd(handler: (reason: string) => void): Disposable {
          // eslint-disable-next-line @typescript-eslint/no-empty-function
          if (subDisposed) return { dispose() {} };
          const endReg = (reason: string): void => handler(reason);
          entry.endHandlers.push(endReg);
          localEndHandlers.push(endReg);
          let endDisposed = false;
          return {
            dispose() {
              if (endDisposed) return;
              endDisposed = true;
              const lIdx = localEndHandlers.indexOf(endReg);
              if (lIdx >= 0) localEndHandlers.splice(lIdx, 1);
              const e = entries[ck];
              if (e) {
                const eIdx = e.endHandlers.indexOf(endReg);
                if (eIdx >= 0) e.endHandlers.splice(eIdx, 1);
              }
            },
          };
        },
      };
    },

    disposePlugin(pluginId: string): void {
      const pKeys = pluginKeys[pluginId];
      if (pKeys) {
        for (const key of Object.keys(pKeys)) {
          const ck = compositeKey(pluginId, key);
          removeKey(ck, pluginId, key);
        }
        delete pluginKeys[pluginId];
      }
      // Clear parked subscribers for any of this plugin's keys that were
      // never exposed (removeKey already handles exposed ones).
      const prefix = compositeKeyPrefix(pluginId);
      for (const ck of Object.keys(parkedSubs)) {
        if (ck.startsWith(prefix)) {
          delete parkedSubs[ck];
        }
      }
      for (const ck of Object.keys(parkedEndHandlers)) {
        if (ck.startsWith(prefix)) {
          delete parkedEndHandlers[ck];
        }
      }
    },
  };
}
