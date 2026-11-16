// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { createRevisionByHashIndex } from "../revisionByHashIndex";

// revisionByHashIndex — revisionHash → branchId mapping populated by
// the batcher's onEntry hook. The handler uses it to route the
// bundle's missing-merge-parent backfill requests (which carry
// `Revision: hash` but no `Branch`) through the batcher's coalesced
// host call instead of falling through to a direct lore.send.

describe("revisionByHashIndex", () => {
  it("returns null for an unrecorded hash", () => {
    const index = createRevisionByHashIndex();
    expect(index.lookup("h1")).toBeNull();
  });

  it("returns the branchId after recording a hash → branch mapping", () => {
    const index = createRevisionByHashIndex();
    index.record("h1", "b1");
    expect(index.lookup("h1")).toBe("b1");
  });

  it("returns null for a hash that was cleared", () => {
    const index = createRevisionByHashIndex();
    index.record("h1", "b1");
    index.clear();
    expect(index.lookup("h1")).toBeNull();
  });

  it("supports multiple distinct hash → branch entries", () => {
    const index = createRevisionByHashIndex();
    index.record("h1", "b1");
    index.record("h2", "b2");
    index.record("h3", "b1");
    expect(index.lookup("h1")).toBe("b1");
    expect(index.lookup("h2")).toBe("b2");
    expect(index.lookup("h3")).toBe("b1");
  });

  it("overwrites an existing mapping when the same hash is recorded twice", () => {
    // Edge case — a revision should logically belong to one branch,
    // but if the same hash is recorded against two branches (e.g.
    // a cherry-pick or a typo in upstream), the most recent
    // recording wins.
    const index = createRevisionByHashIndex();
    index.record("h1", "b1");
    index.record("h1", "b2");
    expect(index.lookup("h1")).toBe("b2");
  });

  it("ignores empty-string hashes", () => {
    // The upstream protocol uses "" as a sentinel for "no parent" in
    // root revisions. Never index that.
    const index = createRevisionByHashIndex();
    index.record("", "b1");
    expect(index.lookup("")).toBeNull();
  });

  it("caps size at capacity and evicts the oldest entries on overflow", () => {
    // The index is bounded — inserting capacity + N distinct hashes
    // keeps size at capacity, evicting the N least-recently-used.
    const index = createRevisionByHashIndex(3);
    index.record("h1", "b1");
    index.record("h2", "b2");
    index.record("h3", "b3");
    index.record("h4", "b4"); // evicts h1 (oldest)
    index.record("h5", "b5"); // evicts h2 (now oldest)
    expect(index.lookup("h1")).toBeNull();
    expect(index.lookup("h2")).toBeNull();
    expect(index.lookup("h3")).toBe("b3");
    expect(index.lookup("h4")).toBe("b4");
    expect(index.lookup("h5")).toBe("b5");
  });

  it("refreshes recency on lookup so a hit survives a later eviction", () => {
    // A lookup hit bumps the entry to most-recently-used, so it
    // outlives an eviction that would otherwise drop it.
    const index = createRevisionByHashIndex(3);
    index.record("h1", "b1");
    index.record("h2", "b2");
    index.record("h3", "b3");
    // Touch h1 — it becomes most-recent, so h2 is now the eldest.
    expect(index.lookup("h1")).toBe("b1");
    index.record("h4", "b4"); // evicts h2, not h1
    expect(index.lookup("h1")).toBe("b1");
    expect(index.lookup("h2")).toBeNull();
    expect(index.lookup("h3")).toBe("b3");
    expect(index.lookup("h4")).toBe("b4");
  });

  it("refreshes recency on overwrite so a re-recorded entry survives eviction", () => {
    // Re-recording an existing hash bumps it to most-recently-used,
    // even when the branchId is unchanged.
    const index = createRevisionByHashIndex(3);
    index.record("h1", "b1");
    index.record("h2", "b2");
    index.record("h3", "b3");
    // Overwrite h1 — it becomes most-recent, so h2 is now the eldest.
    index.record("h1", "b1-updated");
    index.record("h4", "b4"); // evicts h2, not h1
    expect(index.lookup("h1")).toBe("b1-updated");
    expect(index.lookup("h2")).toBeNull();
    expect(index.lookup("h3")).toBe("b3");
    expect(index.lookup("h4")).toBe("b4");
  });

  it("honors a small explicit capacity exactly", () => {
    const index = createRevisionByHashIndex(1);
    index.record("h1", "b1");
    index.record("h2", "b2"); // evicts h1 immediately
    expect(index.lookup("h1")).toBeNull();
    expect(index.lookup("h2")).toBe("b2");
  });
});
