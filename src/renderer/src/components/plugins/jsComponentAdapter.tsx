// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Turns a plugin surface's resolved body into a React element type, shared by
// the page surface (PluginSurfaceRenderer) and the slot surface
// (OverridableSlot). Both accept `lazySlot(() => import("./body"))`, and that
// module may default-export a defineJsComponent() result rather than a React
// component — one helper so both surfaces agree on what a resolved body may be.

import { isJsComponent } from "@lore-vcs/desktop-plugins-sdk";
import {
  PluginBridgeContext,
  PluginIdContext,
} from "@lore-vcs/desktop-plugins-sdk/internal";
import { lazy, memo, useCallback, useContext } from "react";

import { HtmlMountAdapter } from "./HtmlMountAdapter";

import type {
  BrandedJsComponent,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { ComponentType } from "react";

type AnyProps = Record<string, unknown>;
type AnyComponent = ComponentType<AnyProps>;
type AnyBrandedJsComponent = BrandedJsComponent<AnyProps, PluginContract>;

// Not cached here: a new adapter is a new element type, which would remount
// the author's instance, so callers must resolve a body once and keep the
// result — PluginSurfaceRenderer's page cache and OverridableSlot's lazy cache
// do, and React.lazy resolves a loaded module only once.
function createAdapter(branded: AnyBrandedJsComponent): AnyComponent {
  // memo: these props become HtmlMountAdapter's slotProps, which calls
  // update() whenever their identity changes. A propless page spreads a fresh
  // empty object on every parent render, and the shallow compare is what stops
  // that becoming a pointless update() per render.
  return memo(function JsComponentSurface(props: AnyProps) {
    const pluginId = useContext(PluginIdContext);
    const bridge = useContext(PluginBridgeContext);
    // Read at call time so the body still mounts while the plugin is dormant
    // and picks the bridge up when it arrives.
    const getBridge = useCallback((): PluginBridge | null => bridge, [bridge]);

    if (!pluginId) {
      // Both surfaces provide the id above the body, so reaching here is a
      // host wiring bug; the surrounding PluginErrorBoundary reports it.
      throw new Error(
        "[plugins] JsComponent body rendered outside a plugin surface subtree"
      );
    }

    return (
      <HtmlMountAdapter
        branded={branded}
        slotProps={props}
        pluginId={pluginId}
        getBridge={getBridge}
      />
    );
  });
}

// A branded JsComponent becomes an HtmlMountAdapter wrapper; everything else
// is handed to React unexamined, because memo(), forwardRef() and lazy() all
// return objects that no typeof test can tell apart from a plain value.
export function asReactComponent(body: unknown): AnyComponent {
  if (!isJsComponent(body)) return body as AnyComponent;
  return createAdapter(body as unknown as AnyBrandedJsComponent);
}

// React.lazy over a lazySlot loader, adapting the module default so a lazy
// page or slot may resolve a JsComponent as well as a React component.
export function lazyAsReactComponent(
  loader: () => Promise<{ default: unknown }>
): AnyComponent {
  return lazy(async () => {
    const mod = await loader();
    return { default: asReactComponent(mod.default) };
  });
}
