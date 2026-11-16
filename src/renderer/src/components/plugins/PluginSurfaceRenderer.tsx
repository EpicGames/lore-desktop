// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Mounts a plugin page body inside the plugin's scoped bridge context and a
// render-phase error boundary. A body may be a React component, a lazySlot()
// loader, or a defineJsComponent() factory; a lazySlot may resolve to either
// of the other two, so jsComponentAdapter decides what React renders.

import { isLazySlot } from "@lore-vcs/desktop-plugins-sdk";
import {
  PluginBridgeContext,
  PluginDataStoreContext,
  PluginIdContext,
  PluginPageActivationContext,
} from "@lore-vcs/desktop-plugins-sdk/internal";
import { usePluginBridge } from "@renderer/plugins/pluginBridgeRegistry";
import { usePluginDataStore } from "@renderer/plugins/pluginDataStoreRegistry";
import {
  registerActivePluginSurface,
  unregisterActivePluginSurface,
} from "@renderer/plugins/pluginErrorListener";
import {
  isPluginPageActive,
  pluginPageKey,
  subscribeActivePluginPage,
} from "@renderer/plugins/pluginPageActivation";
import log from "electron-log";
import { Suspense, memo, useEffect, useMemo, type ComponentType } from "react";

import { asReactComponent, lazyAsReactComponent } from "./jsComponentAdapter";
import { PluginErrorBoundary } from "./PluginErrorBoundary";

import type { BrandedLazySlot } from "@lore-vcs/desktop-plugins-sdk";
import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";

type HostProps = Readonly<Record<string, unknown>>;

interface SurfaceRecord {
  // The entry.component this wrapper was built from. Every renderer-entry
  // generation evaluates a fresh module graph, so a reloaded page arrives
  // under the same id carrying a NEW body object; without this identity check
  // the id-keyed cache would serve the previous bundle's wrapper forever.
  readonly source: unknown;
  readonly component: ComponentType<HostProps>;
}

// Module-level so remounting a surface doesn't re-import, and two
// instances of the same surface share one module.
// Keys are plugin-supplied ids — Object.create(null) avoids prototype collisions.
const lazyCache: Record<string, SurfaceRecord> = Object.create(null);

function getLazyPluginSurface(
  pluginId: string,
  entry: ContributionEntry
): ComponentType<HostProps> | null {
  const surfaceId = entry.pageId ?? "";
  const key = `${pluginId}::${surfaceId}`;
  const cached = lazyCache[key];
  // A miss on a stale body replaces the record rather than adding one, so a
  // reloading page cannot accumulate wrappers.
  if (cached && cached.source === entry.component) {
    return cached.component;
  }

  if (entry.component == null) {
    log.warn(
      `[PluginSurfaceRenderer] skipped surface "${surfaceId}" for plugin "${pluginId}": ` +
        `component body is null`
    );
    return null;
  }

  // Brand checks come before any shape/typeof inference. Brands are the
  // only reliable discriminant — memo(), forwardRef(), and lazy() return
  // objects that pass type checks but fail typeof === "function".
  if (isLazySlot(entry.component)) {
    const lazyComp = lazyAsReactComponent(
      (entry.component as BrandedLazySlot<unknown>).__loader
    );
    lazyCache[key] = { source: entry.component, component: lazyComp };
    return lazyComp;
  }

  // Eager JsComponent + residual case. asReactComponent wraps a branded
  // JsComponent in the HtmlMountAdapter bridge and hands anything else to
  // React unexamined — no wrapping. Wrapping in lazy() would double-wrap a
  // value that is already a LazyExoticComponent, and <Suspense> in the render
  // path already handles both lazy and eager components uniformly.
  // PluginErrorBoundary catches anything React can't render.
  const Comp = asReactComponent(entry.component);
  lazyCache[key] = { source: entry.component, component: Comp };
  return Comp;
}

// Test-only helper — the cache is module state that outlives a test case, so
// without this a body resolved by one test is still served to the next.
export function __resetLazyPluginSurfaceCacheForTests(): void {
  for (const key of Object.keys(lazyCache)) {
    delete lazyCache[key];
  }
}

export interface PluginSurfaceRendererProps {
  readonly pluginId: string;
  readonly entry: ContributionEntry;
  readonly hostProps?: HostProps;
}

// A re-render here re-renders the whole plugin subtree — for a keep-alive page,
// a full graph redraw per tab switch. Needs callers to keep props stable.
export const PluginSurfaceRenderer = memo(function PluginSurfaceRenderer({
  pluginId,
  entry,
  hostProps,
}: PluginSurfaceRendererProps) {
  const bridge = usePluginBridge(pluginId);
  const dataStore = usePluginDataStore(pluginId);
  const surfaceId = entry.pageId ?? "";

  // Register with the host-level async error listener so unhandled
  // rejections from this subtree get attributed on log. Registered even
  // before the bridge is available so effects that schedule work before
  // `pluginActivated` propagates stay attributable.
  useEffect(() => {
    const key = `${pluginId}::${surfaceId}`;
    registerActivePluginSurface(key, pluginId, surfaceId);
    return () => {
      unregisterActivePluginSurface(key);
    };
  }, [pluginId, surfaceId]);

  // Stable identity: this context wraps the whole plugin subtree.
  const pageActivation = useMemo(() => {
    const key = pluginPageKey(pluginId, surfaceId);
    return {
      isActive: () => isPluginPageActive(key),
      subscribe: subscribeActivePluginPage,
    };
  }, [pluginId, surfaceId]);

  if (!bridge) {
    // Plugin not active yet — catches the race where a page renders before
    // `pluginActivated` has propagated to the bridge registry.
    return null;
  }

  if (!dataStore) {
    // Store not yet created — same race as the bridge check above.
    return null;
  }

  const Lazy = getLazyPluginSurface(pluginId, entry);
  if (!Lazy) return null;

  return (
    <PluginErrorBoundary pluginId={pluginId} surfaceId={surfaceId}>
      <PluginIdContext.Provider value={pluginId}>
        <PluginBridgeContext.Provider value={bridge}>
          <PluginDataStoreContext.Provider value={dataStore}>
            <PluginPageActivationContext.Provider value={pageActivation}>
              <Suspense fallback={null}>
                <Lazy {...hostProps} />
              </Suspense>
            </PluginPageActivationContext.Provider>
          </PluginDataStoreContext.Provider>
        </PluginBridgeContext.Provider>
      </PluginIdContext.Provider>
    </PluginErrorBoundary>
  );
});
