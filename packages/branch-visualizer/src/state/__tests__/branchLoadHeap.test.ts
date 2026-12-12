// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import v8 from "node:v8";
import { runInNewContext } from "node:vm";

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";

import { buildGraphLayout } from "../../utils/graph/graphLayout";
import { selectBranches } from "../selectors/selectBranches";
import { selectRevisions } from "../selectors/selectRevisions";
import { loreBranchListEntries } from "../slices/branchesSlice";
import { loreRevisionHistoryBatch } from "../slices/revisionsSlice";
import { rootReducer } from "../store";

import type { IRevisionMetadata } from "../actions/revisionHistory";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const BRANCHES = Number(process.env.HEAP_BRANCHES ?? 12_000);
const REVISIONS_PER_BRANCH = Number(process.env.HEAP_REVISIONS ?? 40);
const BATCH = 500;
const BUDGET_MIB = Number(process.env.HEAP_BUDGET_MIB ?? 477);

const hex = (n: number, width: number) => n.toString(16).padStart(width, "0");
const hash = (kind: number, n: number) => `${hex(kind, 8)}${hex(n, 56)}`;

const collectGarbage = () => {
  v8.setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  for (let i = 0; i < 3; i++) gc();
};

const heapUsedMiB = () => v8.getHeapStatistics().used_heap_size / 1024 / 1024;

const branchEntry = (i: number): LoreBranchListEntryEventData => ({
  id: `branch-${hex(i, 24)}`,
  name: `feature/team-${i % 40}/task-${i}`,
  location: LoreBranchLocation.REMOTE,
  category: "feature",
  latest: hash(1, i * 1000 + REVISIONS_PER_BRANCH - 1),
  stack: [
    { branch: "main-id", revision: hash(2, i) },
    { branch: `branch-${hex(i >> 1, 24)}`, revision: hash(3, i) },
  ],
  creator: `user-${i % 200}`,
  created: 1_728_900_000_000 + i,
  isCurrent: false,
  archived: false,
});

const revisionEntry = (b: number, r: number) => ({
  event: {
    revision: hash(1, b * 1000 + r),
    revisionNumber: r,
    parent: [r === 0 ? hash(2, b) : hash(1, b * 1000 + r - 1), hash(0, 0)] as [
      string,
      string,
    ],
  },
  metadata: {
    timestamp: 1_728_900_000_000 + b * 1000 + r,
    message: `Change ${r} on branch ${b}: update assets and tune settings`,
    branch: `branch-${hex(b, 24)}`,
    "merged-by": "",
    "created-by": `user-${b % 200}`,
    "committed-by": `user-${b % 200}`,
    "reviewed-by": "",
    "change-request": "",
    "status-checks": "",
  } satisfies IRevisionMetadata,
  location: LoreBranchLocation.REMOTE,
});

const report = (stage: string, base: number) => {
  collectGarbage();
  const retained = heapUsedMiB() - base;
  process.stdout.write(
    `[visualizer-heap] ${stage} branches=${BRANCHES} revisionsPerBranch=${REVISIONS_PER_BRANCH} retainedMiB=${retained.toFixed(1)}\n`
  );
  return retained;
};

describe("branch visualizer heap budget", () => {
  it("bounds retained heap after a 12k-branch load and graph layout", async () => {
    collectGarbage();
    const base = heapUsedMiB();

    const store = configureStore({
      reducer: rootReducer,
      middleware: (gdm) =>
        gdm({ serializableCheck: false, immutableCheck: false }),
    });

    for (let start = 0; start < BRANCHES; start += BATCH) {
      const end = Math.min(start + BATCH, BRANCHES);
      const events = [];
      for (let i = start; i < end; i++) events.push(branchEntry(i));
      store.dispatch(loreBranchListEntries(structuredClone(events)));
    }
    for (let b = 0; b < BRANCHES; b += 20) {
      const entries = [];
      for (let k = b; k < Math.min(b + 20, BRANCHES); k++) {
        for (let r = 0; r < REVISIONS_PER_BRANCH; r++) {
          entries.push(revisionEntry(k, r));
        }
      }
      store.dispatch(
        loreRevisionHistoryBatch({ entries: structuredClone(entries) })
      );
    }
    await new Promise((resolve) => setImmediate(resolve));
    const stateMiB = report("state", base);

    const state = store.getState();
    const revisions = selectRevisions(state);
    const branches = selectBranches(state);
    expect(branches.length).toBe(BRANCHES);
    expect(revisions.length).toBe(BRANCHES * REVISIONS_PER_BRANCH);
    const selectorsMiB = report("state+selectors", base);

    const layout = buildGraphLayout(revisions, branches, null);
    expect(Object.keys(layout.nodes).length).toBeGreaterThan(0);
    const layoutMiB = report("state+selectors+layout", base);

    process.stdout.write(
      `[visualizer-heap] summary stateMiB=${stateMiB.toFixed(1)} selectorsMiB=${selectorsMiB.toFixed(1)} layoutMiB=${layoutMiB.toFixed(1)}\n`
    );
    expect(stateMiB).toBeLessThanOrEqual(BUDGET_MIB * 0.6);
    expect(layoutMiB).toBeLessThanOrEqual(BUDGET_MIB);
  }, 600_000);
});
