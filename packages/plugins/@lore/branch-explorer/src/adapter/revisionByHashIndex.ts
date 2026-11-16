// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-adapter revisionHash → branchId index. Populated by the batcher's
// `onEntry` hook; queried by the revision-history handler to route the
// bundle's missing-merge-parent backfill requests (which carry a
// revisionId but no `Branch`) through the batched path instead of a
// direct per-request host fetch.
//
// Bounded by LRU (default 50,000 entries, ~5-8 MB) because a single
// repo session can emit millions of revision entries; an unbounded
// Record would grow without limit. Eviction is safe: a lookup miss in
// resolveBranchId falls back cleanly to the non-routed path, so
// evicting cold entries only downgrades an optimization, never causing
// incorrect routing. The recency window covers the backfill, which
// only resolves parents of recently-emitted revisions.

export interface RevisionByHashIndex {
  record(revisionHash: string, branchId: string): void;
  lookup(revisionHash: string): string | null;
  clear(): void;
}

export function createRevisionByHashIndex(
  capacity = 50_000
): RevisionByHashIndex {
  // Map (not a POJO) is required here for LRU recency ordering: it
  // iterates in insertion order, so the eldest entry is
  // `keys().next().value`, and delete+re-set bumps a key to
  // most-recently-used in O(1).
  const map = new Map<string, string>();
  return {
    record(revisionHash, branchId) {
      if (revisionHash.length === 0) return;
      // Delete first so a re-record moves the key to the most-recent
      // position (overwrite refreshes recency, most-recent-wins).
      map.delete(revisionHash);
      map.set(revisionHash, branchId);
      // Evict the least-recently-used entry while over capacity.
      while (map.size > capacity) {
        const eldest = map.keys().next().value;
        if (eldest === undefined) break;
        map.delete(eldest);
      }
    },
    lookup(revisionHash) {
      const branchId = map.get(revisionHash);
      if (branchId === undefined) return null;
      // Hit refreshes recency: re-insert to bump to most-recent.
      map.delete(revisionHash);
      map.set(revisionHash, branchId);
      return branchId;
    },
    clear() {
      map.clear();
    },
  };
}
