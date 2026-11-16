// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getActiveFixture } from "./registry.js";

import type { IRevision } from "../mockData.js";

export interface IInjectCommitsParams {
  branchId: string;
  dayMs: number;
  count: number;
  pushed: boolean;
}

export interface IInjectCommitsResult {
  revisionId: string;
  isAppend: boolean;
  insertedAfter: string;
}

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// Falls back to sharing the gap when the requested day would break the chain's
// ascending order.
const timestampsFor = (
  count: number,
  dayMs: number,
  afterMs: number,
  beforeMs: number | undefined
): number[] => {
  const onRequestedDay = Array.from(
    { length: count },
    (_, i) => dayMs + 9 * HOUR_MS + i * MINUTE_MS
  );
  const last = onRequestedDay[onRequestedDay.length - 1];
  if (
    beforeMs === undefined ||
    (last < beforeMs && onRequestedDay[0] > afterMs)
  ) {
    return onRequestedDay;
  }
  const step = (beforeMs - afterMs) / (count + 1);
  return Array.from({ length: count }, (_, i) =>
    Math.round(afterMs + step * (i + 1))
  );
};

// Mutates the active fixture in place, so a reload resets it.
export const injectCommits = ({
  branchId,
  dayMs,
  count,
  pushed,
}: IInjectCommitsParams): IInjectCommitsResult => {
  const fixture = getActiveFixture();
  const branch = fixture.branches[branchId];
  if (!branch) {
    throw new Error(`injectCommits: unknown branch ${branchId}`);
  }

  const ascending = Object.values(fixture.revisions)
    .filter((revision) => revision.branchId === branchId)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (ascending.length === 0) {
    throw new Error(`injectCommits: branch ${branchId} has no revisions`);
  }

  const requestedMs = dayMs + 9 * HOUR_MS;
  const anchor = ascending.reduce<IRevision | undefined>(
    (found, revision) => (revision.createdAt <= requestedMs ? revision : found),
    undefined
  );
  if (!anchor) {
    throw new Error(
      "injectCommits: that day is older than the branch's first revision; " +
        "prepending would re-link the fork point"
    );
  }

  // This branch's own chain only: re-linking a fork would move it.
  const child = ascending.find(
    (revision) => revision.parentIdSelf === anchor.id
  );

  const stamps = timestampsFor(
    count,
    dayMs,
    anchor.createdAt,
    child?.createdAt
  );
  // Above the branch's maximum: numbering from the anchor would collide with
  // the descendants a mid-timeline insert leaves in place.
  let nextNumber =
    ascending.reduce((max, revision) => Math.max(max, revision.number), 0) + 1;
  const userId = anchor.createdBy.id;
  let parent = anchor.id;
  let lastId = anchor.id;

  stamps.forEach((createdAt, i) => {
    const id = `injected-${branchId}-${dayMs}-${i}-${String(
      Object.keys(fixture.revisions).length
    )}`;
    fixture.revisions[id] = {
      id,
      branchId,
      message: `Injected commit ${String(i + 1)}`,
      parentIdSelf: parent,
      parentIdMerge: "",
      createdAt,
      createdBy: { id: userId },
      number: nextNumber,
    };
    nextNumber += 1;
    parent = id;
    lastId = id;
  });

  if (child) {
    child.parentIdSelf = lastId;
  } else {
    branch.latest = lastId;
    if (pushed) {
      branch.latestRemote = lastId;
    }
  }

  return { revisionId: lastId, isAppend: !child, insertedAfter: anchor.id };
};
