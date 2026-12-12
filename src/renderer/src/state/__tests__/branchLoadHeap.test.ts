// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import v8 from "node:v8";
import { runInNewContext } from "node:vm";

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { repository } from "@renderer/plugins/domains/repository";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import { describe, expect, it } from "vitest";

import { loreBranchList } from "../actions/loreBranchList";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import archivedBranchesReducer from "../slices/archivedBranchesSlice";
import branchesReducer, {
  loreBranchListEntries,
} from "../slices/branchesSlice";
import repositoriesReducer from "../slices/repositoriesSlice";
import revisionsReducer, {
  loreRevisionHistoryEntries,
} from "../slices/revisionsSlice";
import usersReducer from "../slices/usersSlice";

import type { RevisionHistoryMetadata } from "../actions/loreRevisionHistory";
import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";

const REPO_ID = "repo-heap";
const REPO_PATH = "/tmp/repo-heap";
const BRANCHES = Number(process.env.HEAP_BRANCHES ?? 12_000);
const REVISIONS_PER_BRANCH = Number(process.env.HEAP_REVISIONS ?? 40);
const BATCH = 500;

const BUDGET_MIB = Number(process.env.HEAP_BUDGET_MIB ?? 312);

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
  latest: hash(1, i * 1000),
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
    parent: [hash(1, b * 1000 + r - 1), hash(0, 0)] as [string, string],
  },
  metadata: {
    repositoryId: REPO_ID,
    branchKey: `branch-${hex(b, 24)}`,
    timestamp: 1_728_900_000_000 + b * 1000 + r,
    title: `Revision ${r} of branch ${b}`,
    message: `Change ${r} on branch ${b}: update assets and tune settings`,
    branch: `branch-${hex(b, 24)}`,
    "merged-by": "",
    "created-by": `user-${b % 200}`,
    "committed-by": `user-${b % 200}`,
    "reviewed-by": "",
    "change-request": "",
    "status-checks": "",
  } satisfies RevisionHistoryMetadata,
});

function makeStore() {
  return configureStore({
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: { local: true, remote: true, archived: false },
      },
    } as never,
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      archivedBranches: archivedBranchesReducer,
    },
    middleware: (gdm) =>
      gdm({ serializableCheck: false, immutableCheck: false }),
    enhancers: (gde) => gde({ autoBatch: false }),
  });
}

function loadSyntheticRepository(store: ReturnType<typeof makeStore>) {
  store.dispatch(
    loreLoadRepository.fulfilled(
      {
        id: REPO_ID,
        repositoryPath: REPO_PATH,
        repositoryName: "repo-heap",
        orgName: null,
        serverUrl: null,
        statusRevision: { branch: "", revision: "abc123" },
        statusFiles: [],
      } as unknown as Parameters<typeof loreLoadRepository.fulfilled>[0],
      "req-load",
      { path: REPO_PATH } as unknown as Parameters<
        typeof loreLoadRepository.fulfilled
      >[2]
    )
  );

  for (let start = 0; start < BRANCHES; start += BATCH) {
    const end = Math.min(start + BATCH, BRANCHES);
    const events = [];
    for (let i = start; i < end; i++) {
      events.push({
        tag: LoreEventTag.BRANCH_LIST_ENTRY,
        tagName: "branchListEntry",
        userContext: 0,
        data: branchEntry(i),
      } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY]);
    }
    store.dispatch(
      loreBranchListEntries({
        commandId: "cmd-list",
        metadata: { repositoryId: REPO_ID },
        events: structuredClone(events),
      })
    );
  }
  for (const location of ["local", "remote"] as const) {
    store.dispatch(
      loreBranchList.fulfilled(undefined, `req-list-${location}`, {
        path: REPO_PATH,
        repositoryId: REPO_ID,
        location,
      })
    );
  }

  for (let b = 0; b < BRANCHES; b++) {
    const entries = [];
    for (let r = 0; r < REVISIONS_PER_BRANCH; r++) {
      entries.push(revisionEntry(b, r));
    }
    store.dispatch(
      loreRevisionHistoryEntries({
        entries: structuredClone(entries),
      })
    );
  }
}

function readBranches(store: ReturnType<typeof makeStore>) {
  const read = repository.data["repository.branches"];
  return typeof read === "function"
    ? read(store.getState())
    : read.select(store.getState());
}

describe("branch load heap budget", () => {
  it("reports and bounds retained heap after a 12k-branch load", () => {
    collectGarbage();
    const before = heapUsedMiB();

    const store = makeStore();
    loadSyntheticRepository(store);
    const branches = readBranches(store);
    expect(branches?.length).toBe(BRANCHES);

    collectGarbage();
    const retained = heapUsedMiB() - before;
    process.stdout.write(
      `[heap] branches=${BRANCHES} revisionsPerBranch=${REVISIONS_PER_BRANCH} retainedMiB=${retained.toFixed(1)}\n`
    );

    expect(store.getState().branches.list[REPO_ID].remote).toBeDefined();
    expect(retained).toBeLessThanOrEqual(BUDGET_MIB);
  }, 300_000);
});
