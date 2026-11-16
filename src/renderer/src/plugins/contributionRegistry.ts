// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-tag contribution registry for plugin slot and page contributions.
// Plugins call `provide(tag, entry)` during register(); host mount points
// subscribe via `subscribe(tag, onChange)` and read via `get(tag)`.
//
// Design choices:
// - `get(tag)` returns a referentially stable frozen array per tag, replaced
//   only when the tag's contributions change. A frozen empty singleton is
//   returned for tags with no contributions, so `useSyncExternalStore` never
//   infinite-loops on identity checks.
// - One subscriber list per tag — sixty mounted OverridableSlots for the same
//   tag share a single list. The slot count never multiplies upstream state.
// - Notifications are coalesced via queueMicrotask: N provide() calls in one
//   tick produce at most one notification per subscriber per tag.
// - Ordering is deterministic: entries are sorted by `order` ascending (default
//   0), then by `pluginId` lexicographic ascending. This is stable across
//   reloads because it depends only on the entry's own data, not registration
//   timing.
// - Page entries carry `nav` metadata so the tab selector can paint tabs
//   without resolving the page body. A secondary index groups
//   page entries by `nav.scope`; `subscribePages(scope)` / `getPages(scope)`
//   expose a single subscription point per scope.

import type { Disposable, PageNav } from "@lore-vcs/desktop-plugins-sdk";

export interface ContributionEntry {
  pluginId: string;
  // React component or lazy loader; opaque to the registry.
  component: unknown;
  mode: string;
  order?: number;
  // Page-only metadata. Present when the entry was registered via a
  // `page:<id>` tag. The tab selector reads these to paint tabs without
  // importing the page body.
  nav?: PageNav;
  keepAlive?: boolean;
  // The page id extracted from the `page:<pluginId>/<pageId>` tag.
  pageId?: string;
}

export interface ContributionRegistry {
  provide(tag: string, entry: ContributionEntry): Disposable;
  get(tag: string): readonly ContributionEntry[];
  subscribe(tag: string, onChange: () => void): Disposable;
  // Page-scope APIs: aggregate all page entries whose nav.scope matches.
  getPages(scope: string): readonly ContributionEntry[];
  subscribePages(scope: string, onChange: () => void): Disposable;
  // Look up a single page entry by pluginId and pageId.
  getPage(pluginId: string, pageId: string): ContributionEntry | undefined;
  disposePlugin(pluginId: string): void;
  clear(): void;
}

// Sentinel shared across all `get` calls for tags with no contributions.
// Single identity means useSyncExternalStore sees the same reference every
// time for empty tags.
const EMPTY: readonly ContributionEntry[] = Object.freeze([]);

// Deterministic sort: `order` ascending (default 0), then pluginId lexicographic.
function compareEntries(a: ContributionEntry, b: ContributionEntry): number {
  const oa = a.order ?? 0;
  const ob = b.order ?? 0;
  if (oa !== ob) return oa - ob;
  if (a.pluginId < b.pluginId) return -1;
  if (a.pluginId > b.pluginId) return 1;
  return 0;
}

export function createContributionRegistry(): ContributionRegistry {
  // Raw contribution lists per tag. Null-prototype: tags are user-controlled.
  const tagEntries: Record<string, ContributionEntry[]> = Object.create(null);

  // Cached sorted+frozen snapshot per tag, replaced on mutation.
  const tagSnapshots: Record<string, readonly ContributionEntry[]> =
    Object.create(null);

  // Subscriber lists per tag. One list per tag regardless of how many
  // OverridableSlots mount for that tag.
  const tagListeners: Record<string, Array<() => void>> = Object.create(null);

  // Reverse index: pluginId → set of tags it contributed to.
  // Enables O(tags-per-plugin) disposePlugin instead of scanning all tags.
  const pluginTags: Record<string, Record<string, true>> = Object.create(null);

  // Coalesced notification bookkeeping.
  let flushScheduled = false;
  const pendingTags: Record<string, true> = Object.create(null);

  // --- Page-scope secondary index ---
  // Maps nav.scope → set of page tags in that scope.
  const scopePageTags: Record<string, Record<string, true>> = Object.create(
    null
  );
  // Cached frozen snapshot per scope, replaced when any page in the scope
  // is added or removed.
  const scopeSnapshots: Record<string, readonly ContributionEntry[]> =
    Object.create(null);
  // Subscriber lists per scope (for subscribePages).
  const scopeListeners: Record<string, Array<() => void>> = Object.create(null);
  // Scopes with pending notifications.
  const pendingScopes: Record<string, true> = Object.create(null);

  // Page-tag → scope reverse lookup for cleanup.
  const pageTagScope: Record<string, string> = Object.create(null);

  // Direct lookup: `${pluginId}::${pageId}` → page tag.
  const pageKeyToTag: Record<string, string> = Object.create(null);

  function rebuildScopeSnapshot(scope: string): void {
    const tags = scopePageTags[scope];
    if (!tags) {
      delete scopeSnapshots[scope];
      return;
    }
    const entries: ContributionEntry[] = [];
    for (const tag of Object.keys(tags)) {
      const arr = tagEntries[tag];
      if (arr) {
        for (const e of arr) entries.push(e);
      }
    }
    if (entries.length === 0) {
      delete scopeSnapshots[scope];
      return;
    }
    // Sort by priority (from nav) ascending, then pluginId.
    entries.sort((a, b) => {
      const pa = a.nav?.priority ?? Number.POSITIVE_INFINITY;
      const pb = b.nav?.priority ?? Number.POSITIVE_INFINITY;
      if (pa !== pb) return pa - pb;
      if (a.pluginId < b.pluginId) return -1;
      if (a.pluginId > b.pluginId) return 1;
      return 0;
    });
    scopeSnapshots[scope] = Object.freeze(entries);
  }

  function markScopeDirty(scope: string): void {
    rebuildScopeSnapshot(scope);
    pendingScopes[scope] = true;
    scheduleFlush();
  }

  function rebuildSnapshot(tag: string): void {
    const raw = tagEntries[tag];
    if (!raw || raw.length === 0) {
      delete tagSnapshots[tag];
      return;
    }
    const sorted = [...raw].sort(compareEntries);
    tagSnapshots[tag] = Object.freeze(sorted);
  }

  function flushPending(): void {
    flushScheduled = false;
    // Snapshot the pending set so mutations during callbacks don't corrupt.
    const tags = Object.keys(pendingTags);
    for (const tag of tags) {
      delete pendingTags[tag];
    }
    const scopes = Object.keys(pendingScopes);
    for (const scope of scopes) {
      delete pendingScopes[scope];
    }
    for (const tag of tags) {
      const listeners = tagListeners[tag];
      if (!listeners || listeners.length === 0) continue;
      // Snapshot so a dispose() inside a callback doesn't corrupt iteration.
      for (const cb of [...listeners]) {
        try {
          cb();
        } catch {
          // Subscriber's problem; one bad callback must not block siblings.
        }
      }
    }
    for (const scope of scopes) {
      const listeners = scopeListeners[scope];
      if (!listeners || listeners.length === 0) continue;
      for (const cb of [...listeners]) {
        try {
          cb();
        } catch {
          // Subscriber's problem.
        }
      }
    }
  }

  function scheduleFlush(): void {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flushPending);
  }

  function markDirty(tag: string): void {
    rebuildSnapshot(tag);
    pendingTags[tag] = true;
    // If this is a page tag, also mark its scope dirty.
    const scope = pageTagScope[tag];
    if (scope) {
      markScopeDirty(scope);
    }
    scheduleFlush();
  }

  function trackPluginTag(pluginId: string, tag: string): void {
    let tags = pluginTags[pluginId];
    if (!tags) {
      tags = Object.create(null) as Record<string, true>;
      pluginTags[pluginId] = tags;
    }
    tags[tag] = true;
  }

  function indexPageEntry(tag: string, entry: ContributionEntry): void {
    if (!tag.startsWith("page:") || !entry.nav) return;
    const scope = entry.nav.scope;
    pageTagScope[tag] = scope;
    let scopeTags = scopePageTags[scope];
    if (!scopeTags) {
      scopeTags = Object.create(null) as Record<string, true>;
      scopePageTags[scope] = scopeTags;
    }
    scopeTags[tag] = true;
    if (entry.pageId) {
      pageKeyToTag[`${entry.pluginId}::${entry.pageId}`] = tag;
    }
  }

  function unindexPageTag(tag: string, entry: ContributionEntry): void {
    if (!tag.startsWith("page:")) return;
    const scope = pageTagScope[tag];
    if (scope) {
      const scopeTags = scopePageTags[scope];
      if (scopeTags) {
        delete scopeTags[tag];
        if (Object.keys(scopeTags).length === 0) {
          delete scopePageTags[scope];
        }
      }
      markScopeDirty(scope);
    }
    delete pageTagScope[tag];
    if (entry.pageId) {
      delete pageKeyToTag[`${entry.pluginId}::${entry.pageId}`];
    }
  }

  return {
    provide(tag: string, entry: ContributionEntry): Disposable {
      // Page tags (`page:<id>`) are single-entry: exactly one body per page
      // id. A second provide() for the same page tag is a conflict — first
      // wins, mirroring the duplicate-expose rule. Slots compose (append/
      // prepend); pages do not.
      if (tag.startsWith("page:")) {
        const existing = tagEntries[tag];
        if (existing && existing.length > 0) {
          console.error(
            `[contributionRegistry] duplicate page tag "${tag}": ` +
              `already registered by "${existing[0].pluginId}", ` +
              `rejecting registration from "${entry.pluginId}"`
          );
          return {
            dispose() {
              /* no-op: duplicate page */
            },
          };
        }
      }

      let arr = tagEntries[tag];
      if (!arr) {
        arr = [];
        tagEntries[tag] = arr;
      }
      arr.push(entry);
      trackPluginTag(entry.pluginId, tag);
      indexPageEntry(tag, entry);
      markDirty(tag);

      let disposed = false;
      return {
        dispose(): void {
          if (disposed) return;
          disposed = true;
          const current = tagEntries[tag];
          if (!current) return;
          const idx = current.indexOf(entry);
          if (idx >= 0) current.splice(idx, 1);
          if (current.length === 0) {
            delete tagEntries[tag];
            unindexPageTag(tag, entry);
          }
          markDirty(tag);
        },
      };
    },

    get(tag: string): readonly ContributionEntry[] {
      return tagSnapshots[tag] ?? EMPTY;
    },

    subscribe(tag: string, onChange: () => void): Disposable {
      let listeners = tagListeners[tag];
      if (!listeners) {
        listeners = [];
        tagListeners[tag] = listeners;
      }
      listeners.push(onChange);

      let subDisposed = false;
      return {
        dispose(): void {
          if (subDisposed) return;
          subDisposed = true;
          const arr = tagListeners[tag];
          if (!arr) return;
          const idx = arr.indexOf(onChange);
          if (idx >= 0) arr.splice(idx, 1);
          // Refcounted teardown: clean up transient subscriber bookkeeping
          // when no subscribers remain. The contributions themselves stay —
          // the plugin still owns them via the provide() Disposable.
          if (arr.length === 0) {
            delete tagListeners[tag];
            delete pendingTags[tag];
          }
        },
      };
    },

    getPages(scope: string): readonly ContributionEntry[] {
      return scopeSnapshots[scope] ?? EMPTY;
    },

    subscribePages(scope: string, onChange: () => void): Disposable {
      let listeners = scopeListeners[scope];
      if (!listeners) {
        listeners = [];
        scopeListeners[scope] = listeners;
      }
      listeners.push(onChange);

      let subDisposed = false;
      return {
        dispose(): void {
          if (subDisposed) return;
          subDisposed = true;
          const arr = scopeListeners[scope];
          if (!arr) return;
          const idx = arr.indexOf(onChange);
          if (idx >= 0) arr.splice(idx, 1);
          if (arr.length === 0) {
            delete scopeListeners[scope];
            delete pendingScopes[scope];
          }
        },
      };
    },

    getPage(pluginId: string, pageId: string): ContributionEntry | undefined {
      const tag = pageKeyToTag[`${pluginId}::${pageId}`];
      if (!tag) return undefined;
      const arr = tagEntries[tag];
      return arr?.[0];
    },

    disposePlugin(pluginId: string): void {
      const tags = pluginTags[pluginId];
      if (!tags) return;
      for (const tag of Object.keys(tags)) {
        const arr = tagEntries[tag];
        if (!arr) continue;
        // Remove all entries belonging to this plugin. Walk backwards to
        // avoid index shifting.
        for (let i = arr.length - 1; i >= 0; i--) {
          if (arr[i].pluginId === pluginId) {
            unindexPageTag(tag, arr[i]);
            arr.splice(i, 1);
          }
        }
        if (arr.length === 0) {
          delete tagEntries[tag];
        }
        markDirty(tag);
      }
      delete pluginTags[pluginId];
    },

    clear(): void {
      // Wipe all contributions, snapshots, listeners, and plugin tracking.
      // Used during shutdown to ensure contributions don't survive across
      // start()/shutdown() cycles in tests.
      for (const tag of Object.keys(tagEntries)) {
        delete tagEntries[tag];
      }
      for (const tag of Object.keys(tagSnapshots)) {
        delete tagSnapshots[tag];
      }
      for (const tag of Object.keys(tagListeners)) {
        delete tagListeners[tag];
      }
      for (const pluginId of Object.keys(pluginTags)) {
        delete pluginTags[pluginId];
      }
      for (const tag of Object.keys(pendingTags)) {
        delete pendingTags[tag];
      }
      for (const scope of Object.keys(scopePageTags)) {
        delete scopePageTags[scope];
      }
      for (const scope of Object.keys(scopeSnapshots)) {
        delete scopeSnapshots[scope];
      }
      for (const scope of Object.keys(scopeListeners)) {
        delete scopeListeners[scope];
      }
      for (const scope of Object.keys(pendingScopes)) {
        delete pendingScopes[scope];
      }
      for (const tag of Object.keys(pageTagScope)) {
        delete pageTagScope[tag];
      }
      for (const key of Object.keys(pageKeyToTag)) {
        delete pageKeyToTag[key];
      }
      flushScheduled = false;
    },
  };
}

// Module-level singleton — mirrors pluginDataStoreRegistry / pluginBridgeRegistry.
export const contributionRegistry = createContributionRegistry();

// Test-only helper — tears down all state between test cases.
// Delegates to the public clear() method.
export function __resetContributionRegistryForTests(): void {
  contributionRegistry.clear();
}
