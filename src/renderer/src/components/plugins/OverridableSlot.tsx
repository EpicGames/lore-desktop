// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host mount-point component for plugin slot contributions. Wraps existing
// host UI as children; plugin contributions compose around it via prepend /
// append / replace modes. With no contributions the component renders
// children directly — no wrapper element, no layout change.

import { isJsComponent, isLazySlot } from "@lore-vcs/desktop-plugins-sdk";
import {
  PluginBridgeContext,
  PluginDataStoreContext,
  PluginIdContext,
} from "@lore-vcs/desktop-plugins-sdk/internal";
import {
  contributionRegistry,
  type ContributionEntry,
} from "@renderer/plugins/contributionRegistry";
import { usePluginBridge } from "@renderer/plugins/pluginBridgeRegistry";
import { usePluginDataStore } from "@renderer/plugins/pluginDataStoreRegistry";
import log from "electron-log";
import {
  Suspense,
  memo,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";

import { HtmlMountAdapter } from "./HtmlMountAdapter";
import { lazyAsReactComponent } from "./jsComponentAdapter";
import { PluginErrorBoundary } from "./PluginErrorBoundary";

import type {
  SlotProps,
  SlotTag,
  BrandedJsComponent,
  BrandedLazySlot,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { ComponentType, ReactNode } from "react";

// ---------------------------------------------------------------------------
// useSyncExternalStore wiring — refcounted fan-out per tag
// ---------------------------------------------------------------------------

// Per-tag entry holding the refcounted subscription state. First external
// subscriber for a tag opens one registry subscription; subsequent subscribers
// join the internal fan-out set. Last unsubscribe disposes the registry
// subscription and drops the cache entry so a later remount re-subscribes
// cleanly. Mirrors the refcount pattern in pluginDataStoreAdapter.ts.

interface TagSubscriptionEntry {
  // Stable function references for useSyncExternalStore — never replaced
  // for the lifetime of the entry, so re-renders don't re-subscribe.
  subscribe: (onStoreChange: () => void) => () => void;
  getSnapshot: () => readonly ContributionEntry[];
  // Internal fan-out listeners (the onStoreChange callbacks from each mount).
  listeners: Array<() => void>;
  // The single registry subscription disposable, null before first subscriber.
  registryDisposable: { dispose: () => void } | null;
  // Guard: set during teardown to prevent a mid-teardown notification from
  // resurrecting the subscription.
  tearing: boolean;
}

const subscriberCache: Record<string, TagSubscriptionEntry> =
  Object.create(null);

function getSubscriberPair(tag: string): {
  subscribe: (onStoreChange: () => void) => () => void;
  getSnapshot: () => readonly ContributionEntry[];
} {
  const existing = subscriberCache[tag];
  if (existing) return existing;

  const entry: TagSubscriptionEntry = {
    subscribe: null!,
    getSnapshot: null!,
    listeners: [],
    registryDisposable: null,
    tearing: false,
  };

  // Single callback registered with the contribution registry. Fans out to
  // all internal listeners. Iterates a snapshot copy so a listener that
  // disposes itself or a sibling during notification doesn't corrupt the
  // iteration, and a throwing listener doesn't prevent siblings from firing.
  function registryCallback(): void {
    if (entry.tearing) return;
    for (const cb of [...entry.listeners]) {
      try {
        cb();
      } catch {
        // Listener's problem — must not block siblings.
      }
    }
  }

  entry.subscribe = (onStoreChange: () => void): (() => void) => {
    entry.listeners.push(onStoreChange);

    // First subscriber — open the single registry subscription.
    if (entry.listeners.length === 1 && !entry.registryDisposable) {
      entry.registryDisposable = contributionRegistry.subscribe(
        tag,
        registryCallback
      );
    }

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;

      const idx = entry.listeners.indexOf(onStoreChange);
      if (idx >= 0) entry.listeners.splice(idx, 1);

      // Last subscriber — tear down the registry subscription and drop
      // the cache entry so a future remount re-subscribes cleanly.
      if (entry.listeners.length === 0 && entry.registryDisposable) {
        entry.tearing = true;
        entry.registryDisposable.dispose();
        entry.registryDisposable = null;
        delete subscriberCache[tag];
        entry.tearing = false;
      }
    };
  };

  // getSnapshot must not allocate — the registry already returns a
  // referentially stable frozen array (or a shared empty sentinel).
  entry.getSnapshot = (): readonly ContributionEntry[] =>
    contributionRegistry.get(tag);

  subscriberCache[tag] = entry;
  return entry;
}

function useContributions(tag: string): readonly ContributionEntry[] {
  const { subscribe, getSnapshot } = getSubscriberPair(tag);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// ---------------------------------------------------------------------------
// Lazy component cache
// ---------------------------------------------------------------------------

// WeakMap keyed on the branded loader object — unique per reference,
// avoids the non-unique String(fn) problem, and lets GC reclaim entries
// when a plugin is disposed and its loader is no longer referenced.
type AnyComponent = ComponentType<Record<string, unknown>>;
const lazyCache = new WeakMap<object, AnyComponent>();

function resolveComponent(entry: ContributionEntry): AnyComponent | null {
  const { component } = entry;

  if (component == null) return null;

  // Branded lazy loader — unwrap and wrap in React.lazy. The loaded module
  // may default-export a JsComponent as well as a React component, so the
  // shared adapter resolves what React is handed.
  if (isLazySlot(component)) {
    const cached = lazyCache.get(component);
    if (cached) return cached;

    const LazyComp = lazyAsReactComponent(
      (component as BrandedLazySlot<unknown>).__loader
    );
    lazyCache.set(component, LazyComp);
    return LazyComp;
  }

  // Not a branded lazy — hand to React unexamined. memo(), forwardRef(),
  // and lazy() return objects with a call signature; discriminating on
  // typeof === "function" would reject them.
  return component as AnyComponent;
}

// Deduplicates the "unreachable null" warning so it fires at most once per
// plugin+tag pair, not on every render or StrictMode double-invoke.
const warnedNullContributions: Record<string, true> = Object.create(null);

// ---------------------------------------------------------------------------
// Contribution renderer
// ---------------------------------------------------------------------------

// Renders a single contribution inside its plugin's bridge/store context,
// an error boundary, and Suspense. The context providers mirror
// PluginSurfaceRenderer's pattern so SDK hooks (useBridge, usePluginData)
// work inside slot contributions the same way they work inside pages.
//
// When a plugin has not activated yet, bridge and store are null. A
// contribution that uses no SDK hooks renders normally; one that calls
// useBridge() or usePluginData() will throw, caught by the error boundary
// — the contribution shows "[Plugin failed]" until the plugin activates
// and the reactive subscription triggers a re-render with a real bridge.
const ContributionItem = memo(function ContributionItem({
  entry,
  slotProps,
  tag,
}: {
  readonly entry: ContributionEntry;
  readonly slotProps: Record<string, unknown>;
  readonly tag: string;
}) {
  const bridge = usePluginBridge(entry.pluginId);
  const dataStore = usePluginDataStore(entry.pluginId);

  // resetKey transitions when bridge/store appear so the error boundary
  // can recover from throws that occurred while the plugin was dormant.
  const resetKey = `${bridge ? "b" : ""}${dataStore ? "d" : ""}`;

  // Third arm: branded JsComponent — rendered via HtmlMountAdapter
  // instead of as a React component. Checked before resolveComponent
  // because the branded object is not a function and would be skipped.
  // getBridge is a stable callback that reads the bridge at call time,
  // so HtmlMountAdapter can degrade gracefully when the plugin is dormant.
  const getBridge = useCallback((): PluginBridge | null => bridge, [bridge]);

  if (isJsComponent(entry.component)) {
    return (
      <PluginErrorBoundary
        pluginId={entry.pluginId}
        surfaceId={`slot:${tag}`}
        resetKey={resetKey}
      >
        <PluginIdContext.Provider value={entry.pluginId}>
          <PluginBridgeContext.Provider value={bridge}>
            <PluginDataStoreContext.Provider value={dataStore}>
              <HtmlMountAdapter
                branded={
                  entry.component as BrandedJsComponent<
                    Record<string, unknown>,
                    PluginContract
                  >
                }
                slotProps={slotProps}
                pluginId={entry.pluginId}
                getBridge={getBridge}
              />
            </PluginDataStoreContext.Provider>
          </PluginBridgeContext.Provider>
        </PluginIdContext.Provider>
      </PluginErrorBoundary>
    );
  }

  const Comp = resolveComponent(entry);
  // Should be unreachable — the registrar rejects null before a
  // contribution is ever registered. Reaching here means a host bug.
  if (!Comp) {
    const dedupeKey = `${entry.pluginId}::${tag}`;
    if (!warnedNullContributions[dedupeKey]) {
      warnedNullContributions[dedupeKey] = true;
      log.error(
        `[OverridableSlot] null contribution from plugin "${entry.pluginId}" for tag "${tag}" — this is a host bug`
      );
    }
    return null;
  }

  return (
    <PluginErrorBoundary
      pluginId={entry.pluginId}
      surfaceId={`slot:${tag}`}
      resetKey={resetKey}
    >
      <PluginIdContext.Provider value={entry.pluginId}>
        <PluginBridgeContext.Provider value={bridge}>
          <PluginDataStoreContext.Provider value={dataStore}>
            <Suspense fallback={null}>
              <Comp {...slotProps} />
            </Suspense>
          </PluginDataStoreContext.Provider>
        </PluginBridgeContext.Provider>
      </PluginIdContext.Provider>
    </PluginErrorBoundary>
  );
});

// ---------------------------------------------------------------------------
// slotProps stabilisation
// ---------------------------------------------------------------------------

// Rest destructuring allocates a fresh object every render, so handing `rest`
// straight to the contributions defeats ContributionItem's memo() and re-fires
// HtmlMountAdapter's `[slotProps]` effect — an update() call into every
// JsComponent instance on every parent render. This gives the object a content
// key so useMemo can hold it stable.
//
// Canonical, so it is a key and not a hash: keys are sorted, so insertion
// order cannot matter; `typeof` separates `1` from `"1"` and `null` from
// `undefined`; and a key appears only when present, so `{}` and
// `{ k: undefined }` differ. The value goes in as String(value), not raw —
// JSON.stringify flattens both NaN and Infinity to null. Within one typeof,
// String() is injective on every primitive except -0 (String(-0) is "0"),
// which is encoded separately; Object.is tells the two apart, and so does
// React's own prop comparison.
//
// Returns null for objects, functions and symbols. Every HostSlotPropsMap
// entry is flat primitives by design (slots.ts excludes domain objects
// precisely to keep memo comparisons cheap), so that arm is unreachable today
// — but these have no faithful string form: objects collide on
// "[object Object]", and two symbols with one description stringify alike.
// A collision would hand a contribution stale props, which is worse than not
// memoising, so the caller opts out instead.
//
// Exported for its own tests: the three properties above (order-independent,
// type-distinguishing, missing-key-vs-undefined) are what make it safe to use
// as a memo key, and reaching them through the typed component API would need
// casts that defeat the point.
export function slotPropsSignature(
  props: Record<string, unknown>
): string | null {
  const entries: [string, string, string][] = [];
  for (const key of Object.keys(props).sort()) {
    const value = props[key];
    const kind = typeof value;
    if (
      (kind === "object" && value !== null) ||
      kind === "function" ||
      kind === "symbol"
    ) {
      return null;
    }
    entries.push([key, kind, Object.is(value, -0) ? "-0" : String(value)]);
  }
  return JSON.stringify(entries);
}

// ---------------------------------------------------------------------------
// OverridableSlot
// ---------------------------------------------------------------------------

type OverridableSlotProps<T extends SlotTag> = SlotProps<T> & {
  readonly tag: T;
  readonly children?: ReactNode;
};

// Memo earns its keep: mount points re-render on parent state changes
// (e.g. toolbar re-renders on route change) but contributions are stable.
export const OverridableSlot = memo(function OverridableSlot<T extends SlotTag>(
  props: OverridableSlotProps<T>
) {
  // `children` is excluded here and so never reaches a contribution — the
  // host default is composed around them, not passed into them.
  const { tag, children, ...rest } = props;
  const contributions = useContributions(tag);

  const freshSlotProps = rest as Record<string, unknown>;
  const signature = slotPropsSignature(freshSlotProps);
  const memoisedSlotProps = useMemo(
    () => freshSlotProps,
    // The signature IS the content key for freshSlotProps; depending on the
    // object would defeat the memo, which is the whole point of the hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature]
  );
  // A null signature means a non-primitive prop: reusing a memoised object
  // could serve stale values, so that slot simply goes unmemoised. React may
  // also discard a useMemo cache on its own; recomputing yields the current
  // render's props with a new identity, so the worst case is one extra
  // update() call, never a stale one.
  const slotProps = signature === null ? freshSlotProps : memoisedSlotProps;

  // Partition by mode, preserving the registry's deterministic order.
  // Runs unconditionally so hooks are never called conditionally.
  const { prepend, append, replace } = useMemo(() => {
    const p: ContributionEntry[] = [];
    const a: ContributionEntry[] = [];
    let r: ContributionEntry | null = null;
    for (const entry of contributions) {
      if (entry.mode === "replace") {
        // Last replace wins — consistent with CSS cascade semantics.
        r = entry;
      } else if (entry.mode === "prepend") {
        p.push(entry);
      } else {
        a.push(entry);
      }
    }
    return { prepend: p, append: a, replace: r };
  }, [contributions]);

  const renderContribution = useCallback(
    (entry: ContributionEntry, index: number) => (
      <ContributionItem
        key={`${entry.pluginId}-${index}`}
        entry={entry}
        slotProps={slotProps}
        tag={tag}
      />
    ),
    [slotProps, tag]
  );

  // No contributions → render children directly. No wrapper element,
  // no Fragment — the output is identical to what the mount point had
  // before OverridableSlot was introduced.
  if (contributions.length === 0) {
    return children;
  }

  // A replace contribution suppresses the host default.
  if (replace) {
    return (
      <>
        {prepend.map(renderContribution)}
        <ContributionItem entry={replace} slotProps={slotProps} tag={tag} />
        {append.map(renderContribution)}
      </>
    );
  }

  return (
    <>
      {prepend.map(renderContribution)}
      {children}
      {append.map(renderContribution)}
    </>
  );
}) as <T extends SlotTag>(props: OverridableSlotProps<T>) => ReactNode;
