// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Builds the repository tabs as view-groups: a plugin page attaches as a view
// on its `nav.contributesTo` target group, or becomes its own group with none.
// Sorted by priority -> pluginId, built-in view first.
//
// Reads page entries from the contribution registry (not Redux). The host
// subscribes via `useSyncExternalStore` through `useRegistryPages`, which
// uses the registry's single per-scope subscription — no per-tag
// subscriptions, no Redux.

import { HostNavScopes } from "@lore-vcs/desktop-plugins-sdk";
import { useSyncExternalStore, type ReactNode } from "react";
import { useSelector } from "react-redux";

import {
  contributionRegistry,
  type ContributionEntry,
} from "../../plugins/contributionRegistry";
import {
  buildBuiltInGroups,
  type BuiltInTabsInput,
  type TabGroup,
  type TabView,
} from "../../plugins/repositoryTabsBuiltIns";
import { buildPluginPageUrl } from "../../utils/urlHelpers";

import type { RootState } from "../store";

// Subscribe/getSnapshot pair for useSyncExternalStore. A single subscription
// per scope — the registry coalesces notifications, so N page provide() calls
// in one tick produce at most one re-render.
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

// Trust per plugin, keyed by pluginId. The slice keeps the same map
// reference until it actually changes, so the memoized selector's input
// identity stays stable across unrelated dispatches.
function selectPluginTrustById(
  state: RootState
): Readonly<Record<string, string | undefined>> {
  return state.pluginContributions.trustByPluginId;
}

export interface RepositoryTabsSelectorArgs extends BuiltInTabsInput {
  // Resolves a manifest-declared icon name to a ReactNode. Injected so the
  // selector module stays free of @epicgames/eds-react imports. The pluginId is
  // passed so an unresolvable name can be reported against its author.
  readonly resolveIcon: (
    name: string | undefined,
    pluginId: string
  ) => ReactNode;
}

// Hook that subscribes to the contribution registry for page entries and
// the Redux store for trust data, then builds the tab groups. Replaces the
// old createSelector-based `selectRepositoryTabs`.
export function useRepositoryTabs(
  args: RepositoryTabsSelectorArgs
): readonly TabGroup[] {
  const pageEntries = useSyncExternalStore(subscribeToPages, getPagesSnapshot);
  const trustById = useSelector(selectPluginTrustById);

  return buildTabGroups(pageEntries, trustById, args);
}

// Pure function that builds tab groups from page entries. Extracted so
// tests can call it without hooks.
export function buildTabGroups(
  pageEntries: readonly ContributionEntry[],
  trustById: Readonly<Record<string, string | undefined>>,
  args: RepositoryTabsSelectorArgs
): readonly TabGroup[] {
  const builtInGroups = buildBuiltInGroups(args);
  const builtInIds = new Set(builtInGroups.map((g) => g.id));

  const attachedByTarget: Record<string, TabView[]> = {};
  const standaloneGroups: TabGroup[] = [];

  for (const entry of pageEntries) {
    if (!entry.nav) continue;
    if (entry.nav.scope !== HostNavScopes.RepositoryTabs) continue;

    const pageId = entry.pageId ?? "";
    const view: TabView = {
      id: `${entry.pluginId}::${pageId}`,
      label: entry.nav.label,
      description: entry.nav.description,
      path: buildPluginPageUrl(args.repoId, entry.pluginId, pageId),
      pluginId: entry.pluginId,
      priority: entry.nav.priority,
      trust: (trustById[entry.pluginId] as TabView["trust"]) ?? "verified",
      defaultView: entry.nav.defaultView,
    };

    const target = entry.nav.contributesTo;
    if (target && builtInIds.has(target)) {
      (attachedByTarget[target] ??= []).push(view);
      continue;
    }

    standaloneGroups.push({
      id: view.id,
      label: view.label,
      icon: args.resolveIcon(entry.nav.icon, entry.pluginId),
      priority: view.priority,
      scope: HostNavScopes.RepositoryTabs,
      views: [view],
    });
  }

  // Built-in view stays first; attached plugin views follow, sorted —
  // unless one opts in as defaultView, which is hoisted ahead of the
  // built-in (becoming the tab's default; built-in moves into the switcher).
  const mergedBuiltIns: TabGroup[] = builtInGroups.map((group) => {
    const attached = attachedByTarget[group.id];
    if (!attached || attached.length === 0) return group;

    const sorted = [...attached].sort((a, b) =>
      comparePlugins(a.priority, a.pluginId, b.priority, b.pluginId)
    );

    const defaultIdx = sorted.findIndex((v) => v.defaultView);
    if (defaultIdx >= 0) {
      const [defaultView] = sorted.splice(defaultIdx, 1);
      return { ...group, views: [defaultView, ...group.views, ...sorted] };
    }
    return { ...group, views: [...group.views, ...sorted] };
  });

  return [...mergedBuiltIns, ...standaloneGroups].sort((a, b) => {
    const av = a.views[0];
    const bv = b.views[0];
    return comparePlugins(a.priority, av.pluginId, b.priority, bv.pluginId);
  });
}

// priority -> pluginId. undefined priority sorts last; undefined
// pluginId (built-ins) sorts before any plugin.
function comparePlugins(
  pa: number | undefined,
  ida: string | undefined,
  pb: number | undefined,
  idb: string | undefined
): number {
  const ra = pa ?? Number.POSITIVE_INFINITY;
  const rb = pb ?? Number.POSITIVE_INFINITY;
  if (ra !== rb) return ra - rb;
  return (ida ?? "").localeCompare(idb ?? "");
}

// Looks up a specific plugin page by (pluginId, pageId) from the registry;
// undefined if no match, so callers can render a fallback for unknown pages.
export function lookupPluginPage(
  pluginId: string,
  pageId: string
): ContributionEntry | undefined {
  return contributionRegistry.getPage(pluginId, pageId);
}
