// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Reactive hook for reading (and optionally writing) plugin-owned data keys.
//
// Uses useSyncExternalStore over the renderer plugin data registry so the
// value is consistent across concurrent renders (no tearing). getSnapshot
// returns the registry's referentially stable { exposed, value } object —
// no allocation per call.
//
// Three key categories (resolved at runtime from the calling plugin's id
// and the key string):
//   1. Own renderer-owned key — read + write via the registry.
//   2. Own main-owned key — read-only; the registry parks the subscriber
//      until the host replicates the value from the main process.
//   3. Foreign key (plugin:<id>/<key>) — read-only; an ungranted or
//      missing key yields { exposed: false } rather than throwing.
//
// Typing: a curried factory binds the contract type parameter once at
// module level so call sites infer the key without explicit annotation.
// Overloads ensure a setter exists only for renderer-owned keys.

import { useCallback, useContext, useSyncExternalStore } from "react";

import { PluginDataStoreContext, PluginIdContext } from "./_internal";

import type {
  MainDataKeys,
  MainDataValue,
  PluginContract,
  RendererDataKeys,
  RendererDataValue,
} from "../pluginContract";

// Prefix used by parsePluginKey to identify foreign keys.
const PLUGIN_PREFIX = "plugin:";

// Parse a foreign key into (pluginId, localKey). Scoped npm ids
// (`@scope/name`) contain a `/` inside the id, so when the segment after
// `plugin:` starts with `@`, the id extends to the second `/`.
function parseForeignKey(key: string): { id: string; localKey: string } | null {
  if (!key.startsWith(PLUGIN_PREFIX)) return null;
  const afterPrefix = key.slice(PLUGIN_PREFIX.length);
  const firstSlash = afterPrefix.indexOf("/");
  if (firstSlash === -1) return null;

  if (afterPrefix.startsWith("@")) {
    const secondSlash = afterPrefix.indexOf("/", firstSlash + 1);
    if (secondSlash === -1) return null;
    return {
      id: afterPrefix.slice(0, secondSlash),
      localKey: afterPrefix.slice(secondSlash + 1),
    };
  }

  return {
    id: afterPrefix.slice(0, firstSlash),
    localKey: afterPrefix.slice(firstSlash + 1),
  };
}

// --- Public API ----------------------------------------------------------

// Overload signatures for the hook returned by createPluginDataHook.
// Renderer-owned keys get a setter; main-owned and foreign keys are
// read-only. The plain-string escape hatch covers untyped/foreign keys.
//
// The value is `| undefined` on every overload: the hook is readable
// during the dormant window before the plugin's activate has run
// expose(), and for a key the owner never exposed. Main-owned keys also
// read undefined until the host replicates from the main process.
// Narrowing it away would make a consumer's loading guard look dead.
interface UsePluginData<C extends PluginContract> {
  <K extends RendererDataKeys<C>>(
    key: K
  ): [
    RendererDataValue<C, K> | undefined,
    (value: RendererDataValue<C, K>) => void,
  ];

  <K extends MainDataKeys<C>>(key: K): [MainDataValue<C, K> | undefined];

  (key: string): [unknown];
}

// Curried factory: binds the contract type parameter once at module level
// so call sites infer the key from the argument without explicit generic
// annotation. Materially better ergonomics than a two-parameter hook
// where callers must write usePluginData<MyContract, "theme">("theme").
//
// Tradeoff: if a key name appears in BOTH main.data and renderer.data,
// the renderer overload wins (writable). This is correct — the renderer
// process owns the renderer-side key, and the main-side key with the same
// name is a separate registration. Plugin authors should avoid collisions.
// Stable sentinel returned when the store is absent (plugin not yet
// activated). Same shape as the registry's NOT_EXPOSED so downstream
// code sees a consistent referentially stable object.
const DORMANT_SNAPSHOT: Readonly<{ exposed: false; value: undefined }> =
  Object.freeze({ exposed: false, value: undefined });

// No-op subscribe for the dormant path — the store arriving later triggers
// a re-render via the PluginDataStoreContext provider change, at which
// point useSyncExternalStore re-subscribes to the real store.
function dormantSubscribe(): () => void {
  return () => {};
}

function dormantGetSnapshot(): Readonly<{ exposed: false; value: undefined }> {
  return DORMANT_SNAPSHOT;
}

export function createPluginDataHook<
  C extends PluginContract,
>(): UsePluginData<C> {
  function usePluginData(
    key: string
  ): [unknown] | [unknown, (value: unknown) => void] {
    const pluginId = useContext(PluginIdContext);
    const store = useContext(PluginDataStoreContext);

    if (!pluginId) {
      throw new Error(
        "@lore-vcs/desktop-plugins-sdk/react: no PluginIdContext in context. usePluginData must be called inside a plugin surface subtree."
      );
    }

    // Resolve the target pluginId and local key. Foreign keys carry the
    // target id in the key itself; own keys use the calling plugin's id.
    const foreign = parseForeignKey(key);
    const targetId = foreign ? foreign.id : pluginId;
    const localKey = foreign ? foreign.localKey : key;

    const subscribe = useCallback(
      (onStoreChange: () => void) => {
        if (!store) return () => {};
        return store.subscribe(targetId, localKey, onStoreChange);
      },
      [store, targetId, localKey]
    );

    const getSnapshot = useCallback(() => {
      if (!store) return DORMANT_SNAPSHOT;
      return store.get(targetId, localKey);
    }, [store, targetId, localKey]);

    // When store is null (plugin dormant), useSyncExternalStore uses the
    // dormant callbacks which return the stable DORMANT_SNAPSHOT. When the
    // store appears (context provider re-renders with a real value), the
    // subscribe/getSnapshot callbacks change identity, causing
    // useSyncExternalStore to re-subscribe to the real store.
    const snapshot = useSyncExternalStore(
      store ? subscribe : dormantSubscribe,
      store ? getSnapshot : dormantGetSnapshot
    );

    // Always call useCallback — hooks must not be conditional. The setter
    // is included in the runtime tuple for ALL own keys (both renderer-
    // owned and main-owned) because ownership is a compile-time-only
    // property with no runtime carrier. For main-owned keys the setter
    // is inert (the store has no handle); the overload signatures hide
    // it from the typed surface. Foreign keys return a true 1-tuple.
    const setValue = useCallback(
      (value: unknown) => {
        if (!store) return;
        store.set(targetId, localKey, value);
      },
      [store, targetId, localKey]
    );

    if (foreign) {
      return [snapshot.value];
    }

    return [snapshot.value, setValue];
  }

  // The implementation signature is wider than the overloads (standard
  // TypeScript overload pattern). The cast is safe because the runtime
  // branches (foreign → 1-tuple, own → 2-tuple) match the overload
  // contracts. Main-owned own keys take the 2-tuple path at runtime but
  // the overload hides the setter — see comment on setValue above.
  return usePluginData as UsePluginData<C>;
}
