// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Explicit: src/dev/tsconfig.json does not declare vitest globals.
import { beforeEach, describe, expect, it } from "vitest";

import { injectCommits } from "./injectCommits.js";
import { getActiveFixture, setActiveFixtureId } from "./registry.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Walks parentIdSelf from the branch head, which is exactly what the mock's
// REVISION_HISTORY handler does.
const chainFromHead = (branchId: string) => {
  const fixture = getActiveFixture();
  const branch = fixture.branches[branchId];
  const seen: string[] = [];
  let cursor = branch.latest;
  while (cursor && fixture.revisions[cursor]) {
    if (seen.includes(cursor)) {
      throw new Error("cycle in the revision chain");
    }
    seen.push(cursor);
    cursor = fixture.revisions[cursor].parentIdSelf;
  }
  return seen.map((id) => fixture.revisions[id]);
};

const busiestBranchId = () => {
  const fixture = getActiveFixture();
  const counts = new Map<string, number>();
  for (const revision of Object.values(fixture.revisions)) {
    counts.set(revision.branchId, (counts.get(revision.branchId) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
};

describe("injectCommits", () => {
  beforeEach(() => {
    setActiveFixtureId("dense-multi-year");
  });

  it("inserts mid-timeline without orphaning or reordering the chain", () => {
    const branchId = busiestBranchId();
    const before = chainFromHead(branchId);
    const oldest = before[before.length - 1].createdAt;
    const newest = before[0].createdAt;
    const middleDay =
      Math.floor((oldest + (newest - oldest) / 2) / DAY_MS) * DAY_MS;

    const result = injectCommits({
      branchId,
      dayMs: middleDay,
      count: 3,
      pushed: true,
    });
    const after = chainFromHead(branchId);

    expect(result.isAppend).toBe(false);
    expect(after).toHaveLength(before.length + 3);
    // Reachable from the head, so the mock will emit it.
    expect(after.some((r) => r.id === result.revisionId)).toBe(true);
    // The head is untouched by a mid-timeline insert.
    expect(after[0].id).toBe(before[0].id);
    // chainFromHead returns newest-first; timestamps must not go backwards.
    for (let i = 1; i < after.length; i += 1) {
      expect(after[i].createdAt).toBeLessThanOrEqual(after[i - 1].createdAt);
    }
  });

  it("appends past the head and moves the branch tip", () => {
    const branchId = busiestBranchId();
    const before = chainFromHead(branchId);
    const dayAfterNewest =
      Math.floor(before[0].createdAt / DAY_MS) * DAY_MS + 5 * DAY_MS;

    const result = injectCommits({
      branchId,
      dayMs: dayAfterNewest,
      count: 2,
      pushed: true,
    });
    const after = chainFromHead(branchId);
    const fixture = getActiveFixture();

    expect(result.isAppend).toBe(true);
    expect(fixture.branches[branchId].latest).toBe(result.revisionId);
    expect(fixture.branches[branchId].latestRemote).toBe(result.revisionId);
    expect(after).toHaveLength(before.length + 2);
    expect(after[0].id).toBe(result.revisionId);
  });

  it("numbers injected revisions above the branch's existing maximum", () => {
    const branchId = busiestBranchId();
    const before = chainFromHead(branchId);
    const middleDay =
      Math.floor(
        (before[before.length - 1].createdAt +
          (before[0].createdAt - before[before.length - 1].createdAt) / 2) /
          DAY_MS
      ) * DAY_MS;

    injectCommits({ branchId, dayMs: middleDay, count: 3, pushed: true });
    const numbers = chainFromHead(branchId).map((r) => r.number);

    // Numbering from the insertion anchor collides with the descendants a
    // mid-timeline insert leaves in place.
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("moves the remote pointer only for a push", () => {
    const branchId = busiestBranchId();
    const fixture = getActiveFixture();
    const remoteBefore = fixture.branches[branchId].latestRemote;
    const newestDay =
      Math.floor(chainFromHead(branchId)[0].createdAt / DAY_MS) * DAY_MS;

    const committed = injectCommits({
      branchId,
      dayMs: newestDay + 5 * DAY_MS,
      count: 1,
      pushed: false,
    });

    expect(fixture.branches[branchId].latest).toBe(committed.revisionId);
    expect(fixture.branches[branchId].latestRemote).toBe(remoteBefore);

    const pushed = injectCommits({
      branchId,
      dayMs: newestDay + 10 * DAY_MS,
      count: 1,
      pushed: true,
    });

    expect(fixture.branches[branchId].latestRemote).toBe(pushed.revisionId);
  });

  it("refuses a day older than the branch's first revision", () => {
    const branchId = busiestBranchId();
    const chain = chainFromHead(branchId);
    const beforeOldest = chain[chain.length - 1].createdAt - 30 * DAY_MS;

    expect(() =>
      injectCommits({ branchId, dayMs: beforeOldest, count: 1, pushed: true })
    ).toThrow(/older than/);
  });
});
