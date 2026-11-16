// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Route element for plugin-owned pages. Reads the :pluginId / :pageId URL
// params, looks up the page entry from the contribution registry, and mounts
// the page body via PluginSurfaceRenderer.
//
// On route entry it IPC-fires `plugin:onPage` so plugins declaring
// `onPage:<pluginId>/<pageId>` lazy-activate. A useRef key latch guards
// against strict-mode's double effect-invoke (same key = no-op). The
// activation bus's own idempotency is the correctness guarantee; the latch
// only reduces dev-mode noise.

import { contributionRegistry } from "@renderer/plugins/contributionRegistry";
import { safeDecode } from "@renderer/utils/urlHelpers";
import { ipcEvent } from "@shared/ipcEvents";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useParams } from "react-router-dom";

import { usePluginPageHost } from "./PluginPageHostContext";
import { PluginSurfaceRenderer } from "./PluginSurfaceRenderer";

import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { ReactElement } from "react";

// Subscribe/getSnapshot pair for a specific page tag. The tag is derived
// from the URL params and stays stable across re-renders for the same page.
function usePageEntry(
  pluginId: string | undefined,
  pageId: string | undefined
): ContributionEntry | undefined {
  const tag = pluginId && pageId ? `page:${pageId}` : null;

  const subscribe = (onChange: () => void): (() => void) => {
    if (!tag) return () => {};
    const disposable = contributionRegistry.subscribe(tag, onChange);
    return () => disposable.dispose();
  };

  const getSnapshot = (): ContributionEntry | undefined => {
    if (!pluginId || !pageId) return undefined;
    return contributionRegistry.getPage(pluginId, pageId);
  };

  return useSyncExternalStore(subscribe, getSnapshot);
}

export function PluginPageRoute(): ReactElement | null {
  const params = useParams<"pluginId" | "pageId">();
  const pluginId = safeDecode(params.pluginId);
  const pageId = safeDecode(params.pageId);

  const entry = usePageEntry(pluginId, pageId);
  const host = usePluginPageHost();

  // Ref latch on the pluginId/pageId pair so strict-mode doesn't fire twice.
  const latchRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pluginId || !pageId) return;
    // Renderer half: only ask main to activate a plugin for a page that
    // plugin actually registered. getPage is keyed by `${pluginId}::${pageId}`,
    // so a hit IS the ownership proof.
    //
    // This is a CORRECTNESS GUARD AGAINST HOST BUGS AND BAD URLS, and it is
    // explicitly NOT a security control — same-realm renderer code can call
    // ipcRenderer.invoke directly and bypass it entirely. Recorded so it is
    // not later "hardened" on a misreading of its purpose; the substantive
    // check is main's, in rendererBridgeServer's PLUGIN_ON_PAGE handler.
    //
    // No deadlock with demand activation: renderer entries' register() runs
    // at boot for every installed plugin (rendererEntryLoader.loadRendererEntries,
    // called from RendererPluginRuntime.start before any activation), so a
    // dormant plugin's page is already in the registry. `entry` is in the deps
    // anyway, so a page registered later still fires once when it appears —
    // the latch is what keeps that from double-firing.
    if (!entry) return;
    const key = `${pluginId}/${pageId}`;
    if (latchRef.current === key) return;
    latchRef.current = key;
    void window.electron.ipcRenderer
      .invoke(ipcEvent.PLUGIN_ON_PAGE, { pluginId, pageId })
      .catch((err: unknown) => {
        console.warn(
          `[plugins] plugin:onPage dispatch failed (pluginId=${pluginId}, pageId=${pageId}):`,
          err instanceof Error ? err.message : err
        );
      });
  }, [pluginId, pageId, entry]);

  // Keep-alive registration. When the page opts in via `keepAlive`,
  // PluginPageHost owns the mount — here we only add the entry. unregister is
  // deliberately NOT called on unmount: the entry stays in the registry
  // across navigations so its React tree and stateful DOM survive.
  //
  // Which entry is active is router-derived, so it is settled before this
  // effect runs and cannot lag behind a navigation.
  const keepAlive = entry?.keepAlive;
  const routeKey = pluginId && pageId ? `${pluginId}::${pageId}` : null;
  useEffect(() => {
    if (!keepAlive || !routeKey || !entry) return;
    host.register(routeKey, {
      pluginId: entry.pluginId,
      pageId: entry.pageId ?? "",
      entry,
    });
  }, [keepAlive, routeKey, entry, host]);

  if (!pluginId || !pageId) {
    return <MissingPluginPage pluginId={pluginId} pageId={pageId} />;
  }

  if (!entry) {
    // Unknown page: plugin not registered yet, deactivated, or an invalid
    // pageId. The tab stays in NavigationTabsConnected until the entry
    // leaves the contribution registry.
    return <MissingPluginPage pluginId={pluginId} pageId={pageId} />;
  }

  // Keep-alive branch: the host owns the visible render, so return null.
  if (keepAlive) return null;

  return <PluginSurfaceRenderer pluginId={entry.pluginId} entry={entry} />;
}

interface MissingPluginPageProps {
  readonly pluginId: string | undefined;
  readonly pageId: string | undefined;
}

// Fallback shown when the route matches but no page entry exists for
// the (pluginId, pageId) pair — invalid URL or a deactivated plugin. The
// tab bar stays functional so the user can navigate away.
function MissingPluginPage({ pluginId, pageId }: MissingPluginPageProps) {
  const label =
    pluginId && pageId
      ? `Plugin page "${pageId}" from "${pluginId}" is not available.`
      : "Plugin page is not available.";
  return (
    <div
      data-testid="plugin-page-unavailable"
      style={{ padding: "1rem", color: "var(--eds-color-foreground-muted)" }}
    >
      {label}
    </div>
  );
}
