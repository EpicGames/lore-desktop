// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-side labeled-selector registry ("selectors as events", Path B).
// The label table is built from rendererDomains' data sections — each
// non-$-prefixed key maps to its selector. A single store.subscribe is
// installed lazily on first `on()` call and torn down when no subscribers
// remain (or on explicit dispose). Per-tick evaluation is limited to
// entries with ≥1 subscriber; emits are coalesced via queueMicrotask so a
// burst of Redux dispatches produces at most one callback per entry per
// microtask.
//
// Parameterized keys: subscriptions are keyed by (label, argsHash) where
// argsHash is a canonical stable JSON stringify of the args. Each argsHash
// gets its own memoized selector instance (avoids the size-1 memo pitfall
// of sharing a single createSelector across different args). Argument-less
// keys use argsHash = "" (the empty string).
//
// Ensure hook: data entries declared as `{ select, ensure? }` fire
// `ensure(host)` non-blocking on the FIRST get/on per (label, argsHash).
// The hook warms the backing slice (e.g. dispatches a fetch thunk) but
// MUST NOT delay the resolve/replay. Fire at most once per (label,
// argsHash) until unsubscribed/disposed.

import { rendererDomains } from "./domains";

import type { RootState } from "../state/store";
import type { Disposable } from "@lore-vcs/desktop-plugins-sdk";
import type { Store } from "@reduxjs/toolkit";

type Selector = (s: RootState) => unknown;
type ParameterizedSelector = (s: RootState, args: unknown) => unknown;
type EnsureHook = (host: unknown, args?: unknown) => void;

interface HostEntry {
  // Bare selector for argument-less keys; undefined for parameterized.
  selector?: Selector;
  // Parameterized selector for keyed entries; undefined for argument-less.
  paramSelector?: ParameterizedSelector;
  ensure?: EnsureHook;
}

// Built once at module load from rendererDomains' data sections.
const hostEntries: Record<string, HostEntry> = Object.create(null);

for (const domain of rendererDomains) {
  const data = domain.data;
  if (!data) continue;
  for (const key of Object.keys(data)) {
    if (key.startsWith("$")) continue;
    const raw = (data as Record<string, unknown>)[key];

    if (typeof raw === "function") {
      // Bare selector form.
      hostEntries[key] = { selector: raw as Selector };
    } else if (raw && typeof raw === "object" && "select" in raw) {
      // Object form: { select, ensure? }
      const obj = raw as {
        select: ParameterizedSelector;
        ensure?: EnsureHook;
      };
      // Detect whether select is parameterized (arity > 1) or bare.
      if (obj.select.length > 1) {
        hostEntries[key] = {
          paramSelector: obj.select,
          ensure: obj.ensure,
        };
      } else {
        hostEntries[key] = {
          selector: obj.select as unknown as Selector,
          ensure: obj.ensure,
        };
      }
    }
  }
}

export interface StoreLabelRegistry {
  get(label: string, args?: unknown): Promise<unknown>;
  on(
    label: string,
    cbOrArgs: ((value: unknown) => void) | unknown,
    cb?: (value: unknown) => void
  ): Disposable;
  dispose(): void;
}

interface WatchEntry {
  selector: Selector;
  cbs: Array<(value: unknown) => void>;
  lastValue: unknown;
}

// Canonical stable JSON stringify for args hashing. Sorts object keys
// for determinism. Returns "" for undefined/null (argument-less).
export function stableArgsHash(args: unknown): string {
  if (args === undefined || args === null) return "";
  return JSON.stringify(args, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const sorted: Record<string, unknown> = Object.create(null);
      for (const k of Object.keys(value as Record<string, unknown>).sort()) {
        sorted[k] = (value as Record<string, unknown>)[k];
      }
      return sorted;
    }
    return value;
  });
}

// Composite key for the entries map: "label\0argsHash".
function compositeKey(label: string, argsHash: string): string {
  return argsHash ? `${label}\0${argsHash}` : label;
}

// Returns true if the key is a known host data label (registered by a
// renderer domain). Used by HtmlMountAdapter to route JsComponent data
// reads to the bridge (host keys) vs the per-plugin data store (own keys).
export function isHostDataKey(key: string): boolean {
  return key in hostEntries;
}

// Test-only: register a host entry directly, bypassing domain loading.
// Returns a cleanup function that removes the entry.
export function __registerHostEntryForTests(
  label: string,
  entry: {
    selector?: Selector;
    paramSelector?: ParameterizedSelector;
    ensure?: EnsureHook;
  }
): () => void {
  hostEntries[label] = entry;
  return () => {
    delete hostEntries[label];
  };
}

export function createStoreLabelRegistry(
  store: Store<RootState>,
  ensureHost?: unknown
): StoreLabelRegistry {
  // Active watch entries keyed by compositeKey(label, argsHash).
  // Null-prototype avoids collisions with Object.prototype names.
  const entries: Record<string, WatchEntry> = Object.create(null);

  // Tracks which (label, argsHash) pairs have had ensure() fired.
  // Null-prototype record used as a set.
  const ensuredKeys: Record<string, true> = Object.create(null);

  // Per-argsHash memoized selector cache for parameterized entries.
  // Outer key = label, inner key = argsHash.
  const paramSelectorCache: Record<
    string,
    Record<string, Selector>
  > = Object.create(null);

  let storeUnsubscribe: (() => void) | null = null;
  let disposed = false;
  let flushScheduled = false;

  // Composite keys that changed during the current store tick, pending
  // microtask flush. Null-prototype record used as a set.
  const pendingKeys: Record<string, true> = Object.create(null);

  function resolveHostEntry(label: string): HostEntry {
    const entry = hostEntries[label];
    if (entry) return entry;
    throw new Error(`[plugins] unknown store label: ${label}`);
  }

  // Resolve a concrete Selector for a (label, args) pair. For
  // argument-less entries, returns the bare selector. For parameterized
  // entries, returns a cached closure that binds the args.
  function resolveSelector(label: string, args: unknown): Selector {
    const host = resolveHostEntry(label);
    if (host.selector) return host.selector;
    if (!host.paramSelector) {
      throw new Error(`[plugins] store label "${label}" has no selector`);
    }
    const hash = stableArgsHash(args);
    let cache = paramSelectorCache[label];
    if (!cache) {
      cache = Object.create(null) as Record<string, Selector>;
      paramSelectorCache[label] = cache;
    }
    let cached = cache[hash];
    if (!cached) {
      const boundArgs = args;
      const paramSel = host.paramSelector;
      cached = (state: RootState) => paramSel(state, boundArgs);
      cache[hash] = cached;
    }
    return cached;
  }

  function fireEnsure(label: string, argsHash: string, args: unknown): void {
    const ck = compositeKey(label, argsHash);
    if (ensuredKeys[ck]) return;
    const host = hostEntries[label];
    if (!host?.ensure) return;
    ensuredKeys[ck] = true;
    // Non-blocking: fire-and-forget. Must not delay resolve/replay.
    try {
      host.ensure(ensureHost, args);
    } catch {
      // Ensure hook errors are non-fatal.
    }
  }

  function flushPending(): void {
    flushScheduled = false;
    if (disposed) return;
    for (const key of Object.keys(pendingKeys)) {
      delete pendingKeys[key];
      const entry = entries[key];
      if (!entry || entry.cbs.length === 0) continue;
      // Snapshot so a dispose() inside a callback doesn't corrupt iteration.
      for (const cb of [...entry.cbs]) {
        try {
          cb(entry.lastValue);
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

  // Called on every Redux dispatch tick. Evaluates only entries with active
  // subscribers and emits only when the selector output changes (identity).
  function onStoreTick(): void {
    if (disposed) return;
    const state = store.getState();
    for (const key of Object.keys(entries)) {
      const entry = entries[key];
      if (entry.cbs.length === 0) continue;
      const next = entry.selector(state);
      if (next !== entry.lastValue) {
        entry.lastValue = next;
        pendingKeys[key] = true;
      }
    }
    if (Object.keys(pendingKeys).length > 0) {
      scheduleFlush();
    }
  }

  function ensureStoreSubscribed(): void {
    if (storeUnsubscribe || disposed) return;
    storeUnsubscribe = store.subscribe(onStoreTick);
  }

  function maybeUnsubscribeStore(): void {
    if (Object.keys(entries).length === 0 && storeUnsubscribe) {
      storeUnsubscribe();
      storeUnsubscribe = null;
    }
  }

  // Clean up parameterized selector cache when no entries remain for a
  // label+argsHash.
  function cleanupParamCache(label: string, argsHash: string): void {
    if (!argsHash) return;
    const cache = paramSelectorCache[label];
    if (!cache) return;
    delete cache[argsHash];
    if (Object.keys(cache).length === 0) {
      delete paramSelectorCache[label];
    }
  }

  return {
    get(label: string, args?: unknown): Promise<unknown> {
      const argsHash = stableArgsHash(args);
      const selector = resolveSelector(label, args);
      fireEnsure(label, argsHash, args);
      return Promise.resolve(selector(store.getState()));
    },

    on(
      label: string,
      cbOrArgs: ((value: unknown) => void) | unknown,
      cbParam?: (value: unknown) => void
    ): Disposable {
      // Disambiguate overloads: on(label, cb) vs on(label, args, cb).
      let args: unknown;
      let cb: (value: unknown) => void;
      if (typeof cbOrArgs === "function") {
        args = undefined;
        cb = cbOrArgs as (value: unknown) => void;
      } else {
        if (typeof cbParam !== "function") {
          throw new TypeError(
            `storeLabelRegistry.on(): callback for label "${label}" must be a function, received ${typeof cbParam}`
          );
        }
        args = cbOrArgs;
        cb = cbParam;
      }

      if (disposed) {
        return {
          dispose() {
            // Registry already torn down; nothing was subscribed.
          },
        };
      }

      const argsHash = stableArgsHash(args);
      const ck = compositeKey(label, argsHash);

      let entry = entries[ck];
      if (!entry) {
        entry = {
          selector: resolveSelector(label, args),
          cbs: [],
          lastValue: undefined,
        };
        entries[ck] = entry;
      }
      entry.cbs.push(cb);

      ensureStoreSubscribed();

      fireEnsure(label, argsHash, args);

      // Replay-1: immediately invoke with the current value so the
      // subscriber doesn't have to wait for the next state change.
      const current = entry.selector(store.getState());
      entry.lastValue = current;
      try {
        cb(current);
      } catch {
        // Subscriber's problem.
      }

      let localDisposed = false;
      return {
        dispose() {
          if (localDisposed) return;
          localDisposed = true;
          const arr = entries[ck]?.cbs;
          if (!arr) return;
          const idx = arr.indexOf(cb);
          if (idx >= 0) arr.splice(idx, 1);
          if (arr.length === 0) {
            delete entries[ck];
            delete ensuredKeys[ck];
            cleanupParamCache(label, argsHash);
          }
          maybeUnsubscribeStore();
        },
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (storeUnsubscribe) {
        storeUnsubscribe();
        storeUnsubscribe = null;
      }
      for (const key of Object.keys(entries)) {
        delete entries[key];
      }
      for (const key of Object.keys(pendingKeys)) {
        delete pendingKeys[key];
      }
      for (const key of Object.keys(ensuredKeys)) {
        delete ensuredKeys[key];
      }
      for (const key of Object.keys(paramSelectorCache)) {
        delete paramSelectorCache[key];
      }
    },
  };
}
