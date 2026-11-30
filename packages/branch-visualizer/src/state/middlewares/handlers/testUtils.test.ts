// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import type { RootState } from "../../store";
import type { Dispatch, MiddlewareAPI } from "@reduxjs/toolkit";

export const createMockStoreApi = (
  stateOverrides: Partial<RootState> = {}
): MiddlewareAPI<Dispatch, RootState> => {
  const baseState: RootState = {
    branchesSlice: {
      list: {
        local: [],
        remote: [],
      },
      currentBranchId: null,
      archivedBranches: {},
      revealedArchivedBranchIds: [],
      pendingVisibleArchivedBranchIds: [],
      hiddenArchivedParents: {},
      layoutAnchorNodeId: null,
      viewedBranchId: null,
    },
    revisionsSlice: {
      repositoryId: null,
      list: {
        local: {},
        remote: {},
      },
      revisionsLoaded: {
        local: {},
        remote: {},
      },
      parentRevisionsLoading: {},
      currentRevision: null,
      rewound: false,
      focusRequest: null,
      focusSeq: 0,
      branchPulse: null,
      selectedRevisionId: null,
      selectedBranchId: null,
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
    usersSlice: {
      list: {},
      currentUserId: null,
    },
    filtersSlice: {
      showAllPersonalBranches: false,
      shownPersonalBranchOwners: [],
    },
    languageSlice: {
      language: "en",
      locale: "en",
      received: false,
    },
    ...stateOverrides,
  };

  return {
    dispatch: vi.fn(),
    getState: () => baseState,
  };
};

describe("createMockStoreApi", () => {
  it("Should return a mock store API with default state", () => {
    const storeApi = createMockStoreApi();
    const state = storeApi.getState();

    expect(storeApi.dispatch).toBeDefined();
    expect(state.branchesSlice.list.local).toEqual([]);
    expect(state.revisionsSlice.list.local).toEqual({});
    expect(state.usersSlice.list).toEqual({});
  });

  it("Should allow state overrides", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: { local: [], remote: [] },
        currentBranchId: "test-branch",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });
    const state = storeApi.getState();

    expect(state.branchesSlice.currentBranchId).toBe("test-branch");
  });
});
