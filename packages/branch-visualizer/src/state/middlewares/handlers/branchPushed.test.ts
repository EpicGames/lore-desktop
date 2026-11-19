// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { vi } from "vitest";

import { handleBranchPushed } from "./branchPushed";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import { branchInfoRequested } from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { branchRefreshStarted } from "../../slices/revisionsSlice";

import type { PlatformEvent } from "../../../types/platformEvents";

const createBranchPushedEvent = (
  branchId: string,
  revisionId: string
): PlatformEvent => ({
  tagName: PlatformEventTag.BRANCH_PUSHED,
  data: {
    branchId,
    revisionId,
  },
});

describe("handleBranchPushed", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("Should return early when event tagName does not match BRANCH_PUSHED", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_COMMITTED,
      data: { branchId: "branch-1", revisionId: "rev-1" },
    };

    handleBranchPushed(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should return early when revision already exists in remote state and branch is active", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [],
          remote: [
            {
              location: 1,
              id: "branch-1",
              name: "branch-1",
              category: "default",
              latest: "rev-1",
              stack: [],
              creator: "user-1",
              created: 1700000000,
              isCurrent: false,
              archived: false,
            },
          ],
        },
        currentBranchId: null,
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
      },
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: {},
          remote: {
            "branch-1": {
              "rev-1": {
                revision: "rev-1",
                revisionNumber: 1,
                parent: ["", ""],
                metadata: {
                  timestamp: 1700000000,
                  message: "test",
                  branch: "branch-1",
                  "merged-by": "",
                  "created-by": "user-1",
                  "committed-by": "user-1",
                  "reviewed-by": "",
                  "change-request": "",
                  "status-checks": "",
                },
              },
            },
          },
        },
        revisionsLoaded: {
          local: {},
          remote: {},
        },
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

    const event = createBranchPushedEvent("branch-1", "rev-1");

    handleBranchPushed(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.REMOTE,
      })
    );
  });

  it("Should dispatch branchInfoRequested and revisionHistoryRequested with onlyRemote when revision does not exist", () => {
    const storeApi = createMockStoreApi();
    const event = createBranchPushedEvent("branch-1", "new-rev");

    handleBranchPushed(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(3);
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      1,
      branchInfoRequested("branch-1")
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      2,
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.REMOTE,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      3,
      revisionHistoryRequested({
        branchId: "branch-1",
        onlyRemote: true,
      })
    );
  });

  it("Should dispatch actions when branch exists but revision does not", () => {
    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: {},
          remote: {
            "branch-1": {
              "existing-rev": {
                revision: "existing-rev",
                revisionNumber: 1,
                parent: ["", ""],
                metadata: {
                  timestamp: 1700000000,
                  message: "test",
                  branch: "branch-1",
                  "merged-by": "",
                  "created-by": "user-1",
                  "committed-by": "user-1",
                  "reviewed-by": "",
                  "change-request": "",
                  "status-checks": "",
                },
              },
            },
          },
        },
        revisionsLoaded: {
          local: {},
          remote: {},
        },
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

    const event = createBranchPushedEvent("branch-1", "new-rev");

    handleBranchPushed(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(3);
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      1,
      branchInfoRequested("branch-1")
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      2,
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.REMOTE,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      3,
      revisionHistoryRequested({
        branchId: "branch-1",
        onlyRemote: true,
      })
    );
  });

  it("Should dispatch actions when remoteRevisions is undefined", () => {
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

    const event = createBranchPushedEvent("non-existent-branch", "new-rev");

    handleBranchPushed(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(3);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchRefreshStarted({
        branchId: "non-existent-branch",
        location: LoreBranchLocation.REMOTE,
      })
    );
  });
});
