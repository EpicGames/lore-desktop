// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ulid } from "ulid";
import { describe, expect, it } from "vitest";

import {
  REVISION_SHARD_COUNT,
  deleteBranchRevisions,
  ensureBranchRevisions,
  forEachBranchRevisions,
  getBranchRevisions,
  revisionShardOf,
  shardBranchRevisions,
} from "./revisionShards";
import reducer, {
  initialState,
  loreRevisionHistoryEntries,
} from "./revisionsSlice";
import { selectRevisionsForBranch } from "../selectors/lastLoadedRepositoryRevisionsSelector";

import type { RevisionShards } from "./revisionShards";
import type { RevisionListEntry } from "./revisionsSlice";
import type { RootState } from "../store";

const entry = (revision: string) => ({ revision }) as RevisionListEntry;

const write = (
  state: typeof initialState,
  branchKey: string,
  revision: string
) =>
  reducer(
    state,
    loreRevisionHistoryEntries({
      entries: [
        {
          event: entry(revision),
          metadata: {
            repositoryId: "repo",
            branchKey,
            commandId: ulid(),
          },
        },
      ] as never,
    })
  );

describe("revisionShards", () => {
  it("puts a branch in the same shard every time, within range", () => {
    const shard = revisionShardOf("branch-a");
    expect(revisionShardOf("branch-a")).toBe(shard);
    for (let i = 0; i < 1000; i++) {
      const value = Number(revisionShardOf(`branch-${i}`));
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(REVISION_SHARD_COUNT);
    }
  });

  it("spreads branches across the shards", () => {
    const used = new Set<string>();
    for (let i = 0; i < 12_000; i++) used.add(revisionShardOf(`branch-${i}`));
    expect(used.size).toBe(REVISION_SHARD_COUNT);
  });

  it("round-trips buckets through shardBranchRevisions and the accessors", () => {
    const shards = shardBranchRevisions({
      a: { r1: entry("r1") },
      b: { r2: entry("r2") },
    });
    expect(getBranchRevisions(shards, "a")).toEqual({ r1: entry("r1") });
    expect(getBranchRevisions(shards, "missing")).toBeUndefined();
    expect(getBranchRevisions(undefined, "a")).toBeUndefined();

    const seen: Record<string, string[]> = {};
    forEachBranchRevisions(shards, (branchId, revisions) => {
      seen[branchId] = Object.keys(revisions);
    });
    expect(seen).toEqual({ a: ["r1"], b: ["r2"] });
  });

  it("creates a missing bucket and removes an emptied shard", () => {
    const shards: RevisionShards<RevisionListEntry> = Object.create(null);
    ensureBranchRevisions(shards, "a").r1 = entry("r1");
    expect(getBranchRevisions(shards, "a")).toEqual({ r1: entry("r1") });

    deleteBranchRevisions(shards, "a");
    expect(getBranchRevisions(shards, "a")).toBeUndefined();
    expect(Object.keys(shards)).toEqual([]);
    expect(() => deleteBranchRevisions(shards, "a")).not.toThrow();
  });

  it("keeps a branch named like an Object.prototype key distinct", () => {
    const shards: RevisionShards<RevisionListEntry> = Object.create(null);
    ensureBranchRevisions(shards, "__proto__").r1 = entry("r1");
    ensureBranchRevisions(shards, "toString").r2 = entry("r2");
    expect(getBranchRevisions(shards, "__proto__")).toEqual({
      r1: entry("r1"),
    });
    expect(getBranchRevisions(shards, "toString")).toEqual({
      r2: entry("r2"),
    });
    expect(getBranchRevisions(shards, "constructor")).toBeUndefined();
  });

  // The point of sharding: a write copies one shard, not every branch.
  it("leaves every other shard's object untouched on a write", () => {
    let state = initialState;
    for (let i = 0; i < 2_000; i++) state = write(state, `branch-${i}`, "r0");
    const before = state.list.repo;

    const after = write(state, "branch-7", "r1").list.repo;

    const written = revisionShardOf("branch-7");
    expect(after[written]).not.toBe(before[written]);
    for (const shard of Object.keys(before)) {
      if (shard !== written) expect(after[shard]).toBe(before[shard]);
    }
    expect(getBranchRevisions(after, "branch-7")).toEqual({
      r0: expect.objectContaining({ revision: "r0" }),
      r1: expect.objectContaining({ revision: "r1" }),
    });
  });

  // Inside the written shard only the written bucket may change, or every
  // per-branch selector in that shard recomputes.
  it("leaves the other buckets in the written shard untouched", () => {
    const written = "branch-0";
    const shard = revisionShardOf(written);
    let sibling = "";
    for (let i = 1; !sibling; i++) {
      if (revisionShardOf(`branch-${i}`) === shard) sibling = `branch-${i}`;
    }
    let state = write(initialState, written, "r0");
    state = write(state, sibling, "s0");
    const asRoot = (revisions: typeof initialState) =>
      ({ revisions }) as unknown as RootState;
    const siblingBefore = getBranchRevisions(state.list.repo, sibling);
    const siblingSelectedBefore = selectRevisionsForBranch(
      asRoot(state),
      "repo",
      sibling
    );

    const after = write(state, written, "r1");

    expect(after.list.repo[shard]).not.toBe(state.list.repo[shard]);
    expect(getBranchRevisions(after.list.repo, sibling)).toBe(siblingBefore);
    expect(selectRevisionsForBranch(asRoot(after), "repo", sibling)).toBe(
      siblingSelectedBefore
    );
  });
});
