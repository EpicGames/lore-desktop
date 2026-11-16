// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { vi } from "vitest";

import { handleBranchSynced } from "./branchSynced";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import { setCurrentRevision } from "../../slices/revisionsSlice";

import type { PlatformEvent } from "../../../types/platformEvents";

const createBranchSyncedEvent = (revisionId: string): PlatformEvent => ({
  tagName: PlatformEventTag.BRANCH_SYNCED,
  data: {
    revisionId,
  },
});

describe("handleBranchSynced", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("Should return early when event tagName does not match BRANCH_SYNCED", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId: "branch-1" },
    };

    handleBranchSynced(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should dispatch setCurrentRevision when event is BRANCH_SYNCED", () => {
    const storeApi = createMockStoreApi();
    const event = createBranchSyncedEvent("synced-rev-123");

    handleBranchSynced(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(1);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentRevision("synced-rev-123")
    );
  });

  it("Should dispatch setCurrentRevision regardless of current revision state", () => {
    const storeApi = createMockStoreApi({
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
        currentRevision: "old-rev",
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

    const event = createBranchSyncedEvent("new-synced-rev");

    handleBranchSynced(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(1);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentRevision("new-synced-rev")
    );
  });
});
