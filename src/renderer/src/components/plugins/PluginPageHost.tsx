// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Owner of the keep-alive registry. Wraps the <Outlet /> as children and
// provides PluginPageHostContext so PluginPageRoute can register/unregister.
//
// Every registered entry renders inline; only the entry whose routeKey
// matches the route-derived active page (pluginPageActivation) is visible (display: flex), the rest stay mounted with
// display: none so their React trees and stateful DOM survive navigation.
//
// A useEffect prunes registry entries whose (pluginId, pageId) has left the
// contribution registry. A staged reload is NOT pruned — it disposes and
// re-provides in one tick, so the key never goes absent — which is why the
// render below reads the live contribution entry rather than the registered
// one; see the comment there.

import { HostNavScopes } from "@lore-vcs/desktop-plugins-sdk";
import { contributionRegistry } from "@renderer/plugins/contributionRegistry";
import {
  getActivePluginPage,
  subscribeActivePluginPage,
} from "@renderer/plugins/pluginPageActivation";
import {
  useEffect,
  useMemo,
  useReducer,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  PluginPageHostContext,
  type KeepAliveEntry,
  type PluginPageHostContextValue,
} from "./PluginPageHostContext";
import { PluginSurfaceRenderer } from "./PluginSurfaceRenderer";

import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { CssProps } from "@renderer/theme/styles";

type Registry = Record<string, KeepAliveEntry>;

type RegistryAction =
  | { type: "register"; routeKey: string; entry: KeepAliveEntry }
  | { type: "unregister"; routeKey: string }
  | { type: "syncContributions"; presentRouteKeys: Record<string, true> };

function registryReducer(state: Registry, action: RegistryAction): Registry {
  switch (action.type) {
    case "register": {
      // Idempotent so Strict Mode's double effect-invoke can't duplicate.
      if (state[action.routeKey]) return state;
      return { ...state, [action.routeKey]: action.entry };
    }
    case "unregister": {
      if (!(action.routeKey in state)) return state;
      const next = { ...state };
      delete next[action.routeKey];
      return next;
    }
    case "syncContributions": {
      let changed = false;
      const next: Registry = {};
      for (const key of Object.keys(state)) {
        if (action.presentRouteKeys[key]) {
          next[key] = state[key];
        } else {
          changed = true;
        }
      }
      return changed ? next : state;
    }
  }
}

const hostContainerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  flex: "1 1 auto",
  minHeight: 0,
};

// Base layout for every entry. Visibility toggles via the inline `style`
// prop rather than swapping `css` classes: emotion emits both classes into
// one stylesheet and jsdom's getComputedStyle resolves by insertion order,
// so an inline display wins deterministically in browser and tests alike.
const entryBaseStyle: CssProps = {
  flexDirection: "column",
  flex: "1 1 auto",
  minHeight: 0,
};

// Subscribe/getSnapshot for the contribution registry's page scope.
function subscribeToPages(onChange: () => void): () => void {
  const disposable = contributionRegistry.subscribePages(
    HostNavScopes.RepositoryTabs,
    onChange
  );
  return () => disposable.dispose();
}

function getPagesSnapshot(): readonly ContributionEntry[] {
  return contributionRegistry.getPages(HostNavScopes.RepositoryTabs);
}

export interface PluginPageHostProps {
  readonly children?: ReactNode;
}

export function PluginPageHost({ children }: PluginPageHostProps) {
  const [registry, dispatch] = useReducer(registryReducer, {} as Registry);
  // Route-derived, and the same value pages gate their work on, so what is
  // shown and what is allowed to run cannot disagree.
  const activeKey = useSyncExternalStore(
    subscribeActivePluginPage,
    getActivePluginPage
  );

  // Subscribe to the contribution registry for page entries. Changes are
  // rare (plugin activation/deactivation only).
  const pageEntries = useSyncExternalStore(subscribeToPages, getPagesSnapshot);

  useEffect(() => {
    const presentRouteKeys: Record<string, true> = {};
    for (const entry of pageEntries) {
      if (entry.pageId) {
        presentRouteKeys[`${entry.pluginId}::${entry.pageId}`] = true;
      }
    }
    dispatch({ type: "syncContributions", presentRouteKeys });
  }, [pageEntries]);

  // A reload commits its staged contributions in one tick (disposePlugin then
  // provide), so a keep-alive page's routeKey never leaves the registry and
  // the pruning effect above never drops its entry — rendering the registered
  // KeepAliveEntry would pin the old bundle's body forever. Read the live
  // entry instead, with no fallback to the registered one: a route missing
  // here has genuinely left the scope (a real deactivation), and that body
  // must unmount and dispose in the commit that observes the removal rather
  // than linger for one frame until the pruning effect catches up.
  // Keys are plugin-supplied ids, hence Object.create(null).
  const currentEntries = useMemo(() => {
    const byRouteKey: Record<string, ContributionEntry> = Object.create(null);
    for (const entry of pageEntries) {
      if (entry.pageId) {
        byRouteKey[`${entry.pluginId}::${entry.pageId}`] = entry;
      }
    }
    return byRouteKey;
  }, [pageEntries]);

  const contextValue = useMemo<PluginPageHostContextValue>(
    () => ({
      register: (routeKey, entry) => {
        dispatch({ type: "register", routeKey, entry });
      },
      unregister: (routeKey) => {
        dispatch({ type: "unregister", routeKey });
      },
    }),
    []
  );

  return (
    <PluginPageHostContext.Provider value={contextValue}>
      <div css={hostContainerStyle}>
        {Object.keys(registry).map((routeKey) => {
          const liveEntry = currentEntries[routeKey];
          // Gone from the registry, prune pending: render no wrapper either.
          // An empty active wrapper still takes the flex space, pushing the
          // route's "not available" fallback down for a painted frame.
          if (!liveEntry) return null;
          const visible = routeKey === activeKey;
          return (
            <div
              key={routeKey}
              css={entryBaseStyle}
              style={{ display: visible ? "flex" : "none" }}
            >
              <PluginSurfaceRenderer
                pluginId={liveEntry.pluginId}
                entry={liveEntry}
              />
            </div>
          );
        })}
        {children}
      </div>
    </PluginPageHostContext.Provider>
  );
}
