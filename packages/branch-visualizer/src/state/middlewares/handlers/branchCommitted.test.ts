// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { vi } from "vitest";

import { handleBranchCommitted } from "./branchCommitted";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  revisionInfoRequested,
} from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { branchRefreshStarted } from "../../slices/revisionsSlice";

import type { PlatformEvent } from "../../../types/platformEvents";

const createBranchCommittedEvent = (
  branchId: string,
  revisionId: string
): PlatformEvent => ({
  tagName: PlatformEventTag.BRANCH_COMMITTED,
  data: {
    branchId,
    revisionId,
  },
});

describe("handleBranchCommitted", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("Should return early when event tagName does not match BRANCH_COMMITTED", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId: "branch-1" },
    };

    handleBranchCommitted(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should return early when revision already exists in local state and branch is active", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: 0,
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
          remote: [],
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
          local: {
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

    const event = createBranchCommittedEvent("branch-1", "rev-1");

    handleBranchCommitted(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.LOCAL,
      })
    );
  });

  it("Should dispatch branchInfoRequested, revisionHistoryRequested and revisionInfoRequested when revision does not exist", () => {
    const storeApi = createMockStoreApi();
    const event = createBranchCommittedEvent("branch-1", "new-rev");

    handleBranchCommitted(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(4);
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      1,
      branchInfoRequested("branch-1")
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      2,
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.LOCAL,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      3,
      revisionHistoryRequested({
        branchId: "branch-1",
        onlyLocal: true,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      4,
      revisionInfoRequested({ isCurrentRevision: true })
    );
  });

  it("Should dispatch actions when branch exists but revision does not", () => {
    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: {
          local: {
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

    const event = createBranchCommittedEvent("branch-1", "new-rev");

    handleBranchCommitted(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(4);
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      1,
      branchInfoRequested("branch-1")
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      2,
      branchRefreshStarted({
        branchId: "branch-1",
        location: LoreBranchLocation.LOCAL,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      3,
      revisionHistoryRequested({
        branchId: "branch-1",
        onlyLocal: true,
      })
    );
    expect(storeApi.dispatch).toHaveBeenNthCalledWith(
      4,
      revisionInfoRequested({ isCurrentRevision: true })
    );
  });

  it("Should leave the refresh walk unbounded for the middleware to bound by the cutoff", () => {
    const storeApi = createMockStoreApi({
      revisionsSlice: {
        ...createMockStoreApi().getState().revisionsSlice,
        currentCutoffDate: 1700000000,
      },
    });

    handleBranchCommitted(
      createBranchCommittedEvent("branch-1", "new-rev"),
      storeApi
    );

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      revisionHistoryRequested({ branchId: "branch-1", onlyLocal: true })
    );
  });

  it("Should dispatch actions when localRevisions is undefined", () => {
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

    const event = createBranchCommittedEvent("non-existent-branch", "new-rev");

    handleBranchCommitted(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(4);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchRefreshStarted({
        branchId: "non-existent-branch",
        location: LoreBranchLocation.LOCAL,
      })
    );
  });
});
