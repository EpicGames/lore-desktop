// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { describe, it, expect } from "vitest";

import { loreBranchListEntry } from "../slices/branchesSlice";
import { loreRevisionHistoryBatch } from "../slices/revisionsSlice";
import { loreUserInfoEntry } from "../slices/usersSlice";
import { rootReducer } from "../store";
import { selectRevisionsById, selectRevisions } from "./selectRevisions";

import type { IRevisionMetadata } from "../actions/revisionHistory";
import type { IRevisionData } from "../slices/revisionsSlice";
import type { RootState } from "../store";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";

const createRevision = (
  overrides: Partial<IRevisionData> & { revision: string; branch: string }
): IRevisionData => {
  const { branch, ...rest } = overrides;
  return {
    revisionNumber: 1,
    parent: ["", ""],
    metadata: {
      branch,
      timestamp: 1000,
      message: "test",
      "committed-by": "",
      "reviewed-by": "",
      "created-by": "",
      "merged-by": "",
      "change-request": "",
      "status-checks": "",
    },
    ...rest,
  } as IRevisionData;
};

const createState = (overrides: Partial<RootState> = {}): RootState =>
  ({
    branchesSlice: {
      list: { local: [], remote: [] },
      currentBranchId: null,
    },
    usersSlice: {
      list: {},
      currentUserId: null,
    },
    filtersSlice: {
      showAllPersonalBranches: false,
      shownPersonalBranchOwners: [],
    },
    revisionsSlice: {
      repositoryId: null,
      list: { local: {}, remote: {} },
      revisionsLoaded: { local: {}, remote: {} },
      parentRevisionsLoading: {},
      currentRevision: null,
      rewound: false,
      focusTarget: null,
      branchPulse: null,
      selectedRevisionId: null,
      selectedBranchId: null,
      pendingFocus: null,
      pendingFocusTimestamp: null,
      progressiveLoadStatus: "idle",
      graphVisible: true,
      currentCutoffDate: null,
      initialTimeSpan: null,
      parentResolutionRevisions: {},
      branchListEndedLocations: { local: true, remote: true },
      remoteArchiveDetectionPending: {},
      branchRefreshPending: {},
      branchRefreshTotal: 0,
      parentFetchPending: {},
      parentFetchTotal: 0,
    },
    languageSlice: {
      language: "en",
      locale: "en",
      received: false,
    },
    ...overrides,
  }) as RootState;

describe("selectRevisionsById", () => {
  it("returns empty object when no revisions exist", () => {
    const state = createState();
    const result = selectRevisionsById(state);
    expect(result).toEqual({});
  });

  it("combines local revisions into a map", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "branch-1" });
    const state = createState({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: { "branch-1": { "rev-1": rev1 } },
          remote: {},
        },
        revisionsLoaded: { local: {}, remote: {} },
        parentRevisionsLoading: {},
        currentRevision: null,
        rewound: false,
        focusTarget: null,
        branchPulse: null,
        selectedRevisionId: null,
        selectedBranchId: null,
        pendingFocus: null,
        pendingFocusTimestamp: null,
        progressiveLoadStatus: "idle",
        graphVisible: true,
        currentCutoffDate: null,
        initialTimeSpan: null,
        parentResolutionRevisions: {},
        branchListEndedLocations: { local: true, remote: true },
        remoteArchiveDetectionPending: {},
        branchRefreshPending: {},
        branchRefreshTotal: 0,
        parentFetchPending: {},
        parentFetchTotal: 0,
      },
    });

    const result = selectRevisionsById(state);
    expect(result["rev-1"]).toBeDefined();
    expect(result["rev-1"].revision).toBe("rev-1");
  });

  it("combines remote revisions into a map", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "branch-1" });
    const state = createState({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: {},
          remote: { "branch-1": { "rev-1": rev1 } },
        },
        revisionsLoaded: { local: {}, remote: {} },
        parentRevisionsLoading: {},
        currentRevision: null,
        rewound: false,
        focusTarget: null,
        branchPulse: null,
        selectedRevisionId: null,
        selectedBranchId: null,
        pendingFocus: null,
        pendingFocusTimestamp: null,
        progressiveLoadStatus: "idle",
        graphVisible: true,
        currentCutoffDate: null,
        initialTimeSpan: null,
        parentResolutionRevisions: {},
        branchListEndedLocations: { local: true, remote: true },
        remoteArchiveDetectionPending: {},
        branchRefreshPending: {},
        branchRefreshTotal: 0,
        parentFetchPending: {},
        parentFetchTotal: 0,
      },
    });

    const result = selectRevisionsById(state);
    expect(result["rev-1"]).toBeDefined();
  });

  it("combines local and remote revisions", () => {
    const localRev = createRevision({
      revision: "local-1",
      branch: "branch-1",
    });
    const remoteRev = createRevision({
      revision: "remote-1",
      branch: "branch-1",
    });
    const state = createState({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: { "branch-1": { "local-1": localRev } },
          remote: { "branch-1": { "remote-1": remoteRev } },
        },
        revisionsLoaded: { local: {}, remote: {} },
        parentRevisionsLoading: {},
        currentRevision: null,
        rewound: false,
        focusTarget: null,
        branchPulse: null,
        selectedRevisionId: null,
        selectedBranchId: null,
        pendingFocus: null,
        pendingFocusTimestamp: null,
        progressiveLoadStatus: "idle",
        graphVisible: true,
        currentCutoffDate: null,
        initialTimeSpan: null,
        parentResolutionRevisions: {},
        branchListEndedLocations: { local: true, remote: true },
        remoteArchiveDetectionPending: {},
        branchRefreshPending: {},
        branchRefreshTotal: 0,
        parentFetchPending: {},
        parentFetchTotal: 0,
      },
    });

    const result = selectRevisionsById(state);
    expect(Object.keys(result)).toHaveLength(2);
    expect(result["local-1"]).toBeDefined();
    expect(result["remote-1"]).toBeDefined();
  });

  it("deduplicates revisions with same id", () => {
    const rev = createRevision({ revision: "rev-1", branch: "branch-1" });
    const state = createState({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: { "branch-1": { "rev-1": rev } },
          remote: { "branch-1": { "rev-1": rev } },
        },
        revisionsLoaded: { local: {}, remote: {} },
        parentRevisionsLoading: {},
        currentRevision: null,
        rewound: false,
        focusTarget: null,
        branchPulse: null,
        selectedRevisionId: null,
        selectedBranchId: null,
        pendingFocus: null,
        pendingFocusTimestamp: null,
        progressiveLoadStatus: "idle",
        graphVisible: true,
        currentCutoffDate: null,
        initialTimeSpan: null,
        parentResolutionRevisions: {},
        branchListEndedLocations: { local: true, remote: true },
        remoteArchiveDetectionPending: {},
        branchRefreshPending: {},
        branchRefreshTotal: 0,
        parentFetchPending: {},
        parentFetchTotal: 0,
      },
    });

    const result = selectRevisionsById(state);
    expect(Object.keys(result)).toHaveLength(1);
  });
});

describe("selectRevisions", () => {
  it("returns empty array when no revisions exist", () => {
    const revisionsById = {};
    const result = selectRevisions.resultFunc(revisionsById);
    expect(result).toEqual([]);
  });

  it("sorts revisions by timestamp ascending", () => {
    const rev1 = createRevision({
      revision: "rev-1",
      branch: "branch-1",
      metadata: {
        branch: "branch-1",
        timestamp: 3000,
        message: "third",
        "committed-by": "",
        "reviewed-by": "",
        "created-by": "",
        "merged-by": "",
        "change-request": "",
        "status-checks": "",
      },
    } as Partial<IRevisionData> & { revision: string; branch: string });

    const rev2 = createRevision({
      revision: "rev-2",
      branch: "branch-1",
      metadata: {
        branch: "branch-1",
        timestamp: 1000,
        message: "first",
        "committed-by": "",
        "reviewed-by": "",
        "created-by": "",
        "merged-by": "",
        "change-request": "",
        "status-checks": "",
      },
    } as Partial<IRevisionData> & { revision: string; branch: string });

    const rev3 = createRevision({
      revision: "rev-3",
      branch: "branch-1",
      metadata: {
        branch: "branch-1",
        timestamp: 2000,
        message: "second",
        "committed-by": "",
        "reviewed-by": "",
        "created-by": "",
        "merged-by": "",
        "change-request": "",
        "status-checks": "",
      },
    } as Partial<IRevisionData> & { revision: string; branch: string });

    const revisionsById = {
      "rev-1": rev1,
      "rev-2": rev2,
      "rev-3": rev3,
    };

    const result = selectRevisions.resultFunc(revisionsById);
    expect(result[0].revision).toBe("rev-2");
    expect(result[1].revision).toBe("rev-3");
    expect(result[2].revision).toBe("rev-1");
  });

  it("handles revisions with missing timestamps", () => {
    const rev1 = createRevision({
      revision: "rev-1",
      branch: "branch-1",
    });
    const rev2 = createRevision({
      revision: "rev-2",
      branch: "branch-1",
    });
    rev1.metadata.timestamp = undefined as unknown as number;
    rev2.metadata.timestamp = undefined as unknown as number;

    const result = selectRevisions.resultFunc({
      "rev-1": rev1,
      "rev-2": rev2,
    });
    expect(result).toHaveLength(2);
  });
});

describe("selectRevisions and selectRevisionsById reference stability", () => {
  const makeStore = () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(
      loreBranchListEntry({
        id: "b1",
        name: "main",
        category: "",
        latest: "r1",
        stack: [],
        creator: "user-1",
        created: 1000,
        isCurrent: true,
        location: LoreBranchLocation.REMOTE,
        archived: false,
      } as unknown as LoreBranchListEntryEventData)
    );
    store.dispatch(
      loreRevisionHistoryBatch({
        entries: [
          {
            event: {
              revision: "r1",
              revisionNumber: 1,
              parent: ["", ""],
            } as unknown as LoreRevisionHistoryEntryEventData,
            metadata: {
              branch: "b1",
              timestamp: 1000,
              "committed-by": "user-1",
            } as IRevisionMetadata,
            location: LoreBranchLocation.REMOTE,
          },
        ],
      })
    );
    return store;
  };

  it("keeps both references when a user referenced by revision metadata resolves", () => {
    const store = makeStore();

    const byIdBefore = selectRevisionsById(store.getState());
    const listBefore = selectRevisions(store.getState());

    store.dispatch(loreUserInfoEntry({ id: "user-1", name: "Committer" }));

    expect(selectRevisionsById(store.getState())).toBe(byIdBefore);
    expect(selectRevisions(store.getState())).toBe(listBefore);
  });

  it("keeps selectRevisionsById stable when a branch arrives without revisions", () => {
    const store = makeStore();

    const before = selectRevisionsById(store.getState());

    store.dispatch(
      loreBranchListEntry({
        id: "b2",
        name: "other",
        category: "",
        latest: "",
        stack: [],
        creator: "user-2",
        created: 2000,
        isCurrent: false,
        location: LoreBranchLocation.REMOTE,
        archived: false,
      } as unknown as LoreBranchListEntryEventData)
    );

    expect(selectRevisionsById(store.getState())).toBe(before);
  });
});
