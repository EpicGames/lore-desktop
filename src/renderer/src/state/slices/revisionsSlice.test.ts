// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  shardBranchRevisions,
  getBranchRevisions,
} from "@renderer/state/slices/revisionShards";
import { sliceTester } from "@renderer/utils/sliceTester";
import { ulid } from "ulid";

import reducer, {
  initialState,
  clearBranchRevisions,
  markBranchRevisionsStale,
  pruneStaleBranchRevisions,
  selectRevisionsBranch,
  loreRevisionHistoryEntries,
} from "./revisionsSlice";
import { loreBranchSwitch } from "../actions/loreBranchSwitch";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreRevisionCommit } from "../actions/loreRevisionCommit";
import { loreRevisionSync } from "../actions/loreRevisionSync";
import {
  repositoryStateRemoved,
  revisionBucketsPruned,
} from "../actions/repositoryState";
import { revisionHistoryGapDropped } from "../actions/revisionHistoryGapDropped";

import type { IInitialStateType, RevisionListEntry } from "./revisionsSlice";
import type { RevisionHistoryMetadata } from "../actions/loreRevisionHistory";
import type { LoreRevisionHistoryEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CorrelatedEvent } from "@shared/invoke";

// The middleware now dispatches whole batches; these cases exercise one
// (event, metadata) pair at a time, so wrap each in a single-entry batch.
const singleEntry = (
  payload: CorrelatedEvent<
    LoreRevisionHistoryEntryEventData,
    RevisionHistoryMetadata
  >
) =>
  loreRevisionHistoryEntries({
    commandId: payload.commandId,
    entries: [{ event: payload.event, metadata: payload.metadata }],
  });

describe("revisionsSlice", () => {
  const test = sliceTester(reducer);

  it("adds a new revision entry under repo / branch / revision", () => {
    const payload = {
      metadata: {
        repositoryId: "repo-1",
        branch: "main",
        "created-by": "user-hash-1",
        message: "initial commit",
      },
      event: {
        revision: "revision-hash",
        revisionNumber: 123,
        parent: ["parent-hash", "parent-hash-2"],
      },
      commandId: ulid(),
    } as unknown as CorrelatedEvent<
      LoreRevisionHistoryEntryEventData,
      RevisionHistoryMetadata
    >;

    const action = singleEntry(payload);

    test(initialState, action, {
      isCommitting: false,
      committingRepositoryId: null,
      isSyncing: false,
      isLoadingMore: false,
      pendingFirstPageReads: {},
      staleBranches: {},
      selectedRevisionsBranchId: null,
      selectedRevisionsRepositoryId: null,
      list: {
        "repo-1": shardBranchRevisions({
          main: {
            ["revision-hash"]: {
              revision: "revision-hash",
              revisionNumber: 123,
              parent: ["parent-hash", "parent-hash-2"],
              metadata: payload.metadata,
            },
          },
        }),
      },
    });
  });

  it("stores entries under branchKey when present, ignoring metadata.branch", () => {
    // Simulates the new-branch case: SDK tags inherited revisions with the
    // parent branch via metadata.branch, but we want them stored under the
    // branch the user is viewing so the revisions list isn't empty.
    const payload = {
      metadata: {
        repositoryId: "repo-1",
        // SDK-reported original branch (where the revision was first committed)
        branch: "parent-branch-id",
        // Where we want the revision stored (the branch the user is viewing)
        branchKey: "new-branch-id",
        "created-by": "user-hash-1",
        message: "initial commit",
      },
      event: {
        revision: "revision-hash",
        revisionNumber: 1,
        parent: ["parent-hash", "parent-hash-2"],
      },
      commandId: ulid(),
    } as unknown as CorrelatedEvent<
      LoreRevisionHistoryEntryEventData,
      RevisionHistoryMetadata
    >;

    const action = singleEntry(payload);

    test(initialState, action, {
      isCommitting: false,
      committingRepositoryId: null,
      isSyncing: false,
      isLoadingMore: false,
      pendingFirstPageReads: {},
      staleBranches: {},
      selectedRevisionsBranchId: null,
      selectedRevisionsRepositoryId: null,
      list: {
        "repo-1": shardBranchRevisions({
          "new-branch-id": {
            ["revision-hash"]: {
              revision: "revision-hash",
              revisionNumber: 1,
              parent: ["parent-hash", "parent-hash-2"],
              metadata: payload.metadata,
            },
          },
        }),
      },
    });
  });

  it("merges into existing repository and branch maps", () => {
    const initialState = {
      isCommitting: false,
      isSyncing: false,
      isLoadingMore: false,
      pendingFirstPageReads: {},
      staleBranches: {},
      selectedRevisionsBranchId: null,
      list: {
        "repo-1": shardBranchRevisions({
          main: {
            ["revision-hash"]: {
              revision: "revision-hash",
              revisionNumber: 123,
              parent: ["parent-hash", "parent-hash-2"],
              metadata: { repositoryId: "repo-1", branch: "main" },
            },
          },
        }),
      },
    } as unknown as IInitialStateType;

    const payload = {
      metadata: {
        repositoryId: "repo-1",
        branch: "main",
        "created-by": "user-hash-1",
        message: "initial commit",
      },
      event: {
        revision: "revision-hash-2",
        revisionNumber: 124,
        parent: ["parent-hash", "parent-hash-2"],
      },
      commandId: ulid(),
    } as unknown as CorrelatedEvent<
      LoreRevisionHistoryEntryEventData,
      RevisionHistoryMetadata
    >;

    const action = singleEntry(payload);

    test(initialState, action, {
      isCommitting: false,
      isSyncing: false,
      isLoadingMore: false,
      pendingFirstPageReads: {},
      staleBranches: {},
      selectedRevisionsBranchId: null,
      list: {
        "repo-1": shardBranchRevisions({
          main: {
            ["revision-hash"]: getBranchRevisions(
              initialState.list["repo-1"],
              "main"
            )!["revision-hash"],
            ["revision-hash-2"]: {
              revision: "revision-hash-2",
              revisionNumber: 124,
              parent: ["parent-hash", "parent-hash-2"],
              metadata: payload.metadata,
            },
          },
        }),
      },
    });
  });

  it("flags isCommitting and the committing repository for the loreRevisionCommit lifecycle", () => {
    const commitArgs = {
      repositoryId: "repo-1",
      repositoryPath: "/repos/repo-1",
      message: "msg",
    };
    const committing = {
      ...initialState,
      isCommitting: true,
      committingRepositoryId: "repo-1",
    };
    test(
      initialState,
      loreRevisionCommit.pending("req", commitArgs),
      committing
    );
    test(
      committing,
      loreRevisionCommit.fulfilled(undefined, "req", commitArgs),
      initialState
    );
    test(
      committing,
      loreRevisionCommit.rejected(new Error("failed"), "req", commitArgs),
      initialState
    );
  });

  it("prunes stale revisions not present in fresh fetch", () => {
    const makeEntry = (revision: string, revisionNumber: number) =>
      singleEntry({
        metadata: {
          repositoryId: "repo-1",
          branch: "main",
          "created-by": "user-1",
          message: "",
        },
        event: { revision, revisionNumber, parent: [] },
        commandId: ulid(),
      } as unknown as CorrelatedEvent<
        LoreRevisionHistoryEntryEventData,
        RevisionHistoryMetadata
      >);

    // Start with two revisions (simulating pre-merge state with a forked revision)
    let state = reducer(initialState, makeEntry("rev-shared", 98));
    state = reducer(state, makeEntry("rev-local", 99));
    state = reducer(state, makeEntry("rev-forked", 99));

    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(3);

    // Mark stale, then simulate fresh fetch that only returns shared + local + merge
    state = reducer(
      state,
      markBranchRevisionsStale({ repositoryId: "repo-1", branchId: "main" })
    );
    state = reducer(state, makeEntry("rev-shared", 98));
    state = reducer(state, makeEntry("rev-local", 99));
    state = reducer(state, makeEntry("rev-merge", 100));

    // All 4 still present (old + new merged together)
    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(4);

    // Prune removes only rev-forked (not in fresh fetch)
    state = reducer(
      state,
      pruneStaleBranchRevisions({ repositoryId: "repo-1", branchId: "main" })
    );

    const remaining = Object.keys(
      getBranchRevisions(state.list["repo-1"], "main")!
    );
    expect(remaining).toHaveLength(3);
    expect(remaining).toContain("rev-shared");
    expect(remaining).toContain("rev-local");
    expect(remaining).toContain("rev-merge");
    expect(remaining).not.toContain("rev-forked");
    expect(state.staleBranches).toEqual({});
  });

  it("keeps cached revisions when the fresh fetch returned no entries", () => {
    const makeEntry = (revision: string, revisionNumber: number) =>
      singleEntry({
        metadata: {
          repositoryId: "repo-1",
          branch: "main",
          "created-by": "user-1",
          message: "",
        },
        event: { revision, revisionNumber, parent: [] },
        commandId: ulid(),
      } as unknown as CorrelatedEvent<
        LoreRevisionHistoryEntryEventData,
        RevisionHistoryMetadata
      >);

    let state = reducer(initialState, makeEntry("rev-1", 1));
    state = reducer(state, makeEntry("rev-2", 2));
    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(2);

    // A failed refetch (e.g. "not found") marks the branch stale but streams
    // no entries; pruning must not wipe the cached list.
    state = reducer(
      state,
      markBranchRevisionsStale({ repositoryId: "repo-1", branchId: "main" })
    );
    state = reducer(
      state,
      pruneStaleBranchRevisions({ repositoryId: "repo-1", branchId: "main" })
    );

    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(2);
    expect(state.staleBranches).toEqual({});
  });

  it("clears a branch's revision bucket, leaving other branches intact", () => {
    const makeEntry = (
      branch: string,
      revision: string,
      revisionNumber: number
    ) =>
      singleEntry({
        metadata: {
          repositoryId: "repo-1",
          branch,
          "created-by": "user-1",
          message: "",
        },
        event: { revision, revisionNumber, parent: [] },
        commandId: ulid(),
      } as unknown as CorrelatedEvent<
        LoreRevisionHistoryEntryEventData,
        RevisionHistoryMetadata
      >);

    let state = reducer(initialState, makeEntry("main", "rev-1", 1));
    state = reducer(state, makeEntry("main", "rev-2", 2));
    state = reducer(state, makeEntry("feature", "rev-3", 3));
    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(2);

    state = reducer(
      state,
      clearBranchRevisions({ repositoryId: "repo-1", branchId: "main" })
    );

    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toHaveLength(0);
    // Other branches are untouched.
    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "feature")!)
    ).toEqual(["rev-3"]);
  });

  it("clearBranchRevisions is a no-op for an unknown repo / branch", () => {
    const state = reducer(
      initialState,
      clearBranchRevisions({ repositoryId: "nope", branchId: "nope" })
    );
    expect(state).toEqual(initialState);
  });

  it("drops a removed repository's histories and stale markers only", () => {
    const entry = {} as RevisionListEntry;
    const state = reducer(
      {
        ...initialState,
        list: {
          "repo-1": shardBranchRevisions({ main: { a: entry } }),
          "repo-2": shardBranchRevisions({ main: { b: entry } }),
        },
        staleBranches: { "repo-1:main": {}, "repo-2:main": {} },
      },
      repositoryStateRemoved({ repositoryId: "repo-1" })
    );
    expect(Object.keys(state.list)).toEqual(["repo-2"]);
    expect(Object.keys(state.staleBranches)).toEqual(["repo-2:main"]);
  });

  it("prunes histories of branches outside the keep list", () => {
    const entry = {} as RevisionListEntry;
    const state = reducer(
      {
        ...initialState,
        list: {
          "repo-1": shardBranchRevisions({
            live: { a: entry },
            gone: { b: entry },
          }),
        },
      },
      revisionBucketsPruned({ repositoryId: "repo-1", keepBranchIds: ["live"] })
    );
    expect(getBranchRevisions(state.list["repo-1"], "live")).toEqual({
      a: entry,
    });
    expect(getBranchRevisions(state.list["repo-1"], "gone")).toBeUndefined();
  });

  it("revisionHistoryGapDropped removes only the given hashes from one branch", () => {
    const entry = {} as RevisionListEntry;
    const state = reducer(
      {
        ...initialState,
        list: {
          "repo-1": shardBranchRevisions({
            main: { fresh: entry, old1: entry, old2: entry },
            feature: { old1: entry },
          }),
        },
      },
      revisionHistoryGapDropped({
        repositoryId: "repo-1",
        branchId: "main",
        hashes: ["old1", "old2", "missing"],
      })
    );

    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "main")!)
    ).toEqual(["fresh"]);
    expect(
      Object.keys(getBranchRevisions(state.list["repo-1"], "feature")!)
    ).toEqual(["old1"]);
  });

  it("sets selectedRevisionsBranchId", () => {
    test(initialState, selectRevisionsBranch("main-id"), {
      ...initialState,
      selectedRevisionsBranchId: "main-id",
    });

    test(
      { ...initialState, selectedRevisionsBranchId: "main-id" },
      selectRevisionsBranch(null),
      {
        ...initialState,
        selectedRevisionsBranchId: null,
      }
    );
  });

  it("resets selectedRevisionsBranchId on loreBranchSwitch.pending", () => {
    test(
      { ...initialState, selectedRevisionsBranchId: "some-branch-id" },
      { type: loreBranchSwitch.pending.type },
      { ...initialState, selectedRevisionsBranchId: null }
    );
  });

  const loadFulfilled = (id: string, arg: object = {}) =>
    loreLoadRepository.fulfilled(
      { id } as ReturnType<typeof loreLoadRepository.fulfilled>["payload"],
      "req-id",
      arg as Parameters<typeof loreLoadRepository>[0]
    );

  it("keeps the revisions branch override on a same-repo reload", () => {
    test(
      {
        ...initialState,
        selectedRevisionsBranchId: "some-branch-id",
        selectedRevisionsRepositoryId: "repo-1",
      },
      loadFulfilled("repo-1"),
      {
        ...initialState,
        selectedRevisionsBranchId: "some-branch-id",
        selectedRevisionsRepositoryId: "repo-1",
      }
    );
  });

  it("clears the revisions branch override when a different repo is loaded", () => {
    test(
      {
        ...initialState,
        selectedRevisionsBranchId: "some-branch-id",
        selectedRevisionsRepositoryId: "repo-1",
      },
      loadFulfilled("repo-2"),
      {
        ...initialState,
        selectedRevisionsBranchId: null,
        selectedRevisionsRepositoryId: "repo-2",
      }
    );
  });

  it("ignores non-activating (import) loads", () => {
    test(
      {
        ...initialState,
        selectedRevisionsBranchId: "some-branch-id",
        selectedRevisionsRepositoryId: "repo-1",
      },
      loadFulfilled("repo-2", { activate: false }),
      {
        ...initialState,
        selectedRevisionsBranchId: "some-branch-id",
        selectedRevisionsRepositoryId: "repo-1",
      }
    );
  });

  it("flags isSyncing correctly for loreRevisionSync lifecycle", () => {
    test(
      initialState,
      { type: loreRevisionSync.pending.type },
      {
        ...initialState,
        isSyncing: true,
      }
    );
    test(
      { ...initialState, isSyncing: true },
      { type: loreRevisionSync.fulfilled.type },
      {
        ...initialState,
        isSyncing: false,
      }
    );
    test(
      { ...initialState, isSyncing: true },
      { type: loreRevisionSync.rejected.type },
      {
        ...initialState,
        isSyncing: false,
      }
    );
  });
});
