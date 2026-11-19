// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { vi } from "vitest";

import { createFocusRevisionHandler } from "./focusRevision";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import { branchInfoRequested } from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { setFocusTarget, setPendingFocus } from "../../slices/revisionsSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

type ThrottledHandler = PlatformEventHandler & {
  cancel: () => void;
  flush: () => void;
};

const handleFocusRevision = createFocusRevisionHandler();

const createFocusRevisionEvent = (
  branchId: string,
  revisionId: string
): PlatformEvent => ({
  tagName: PlatformEventTag.FOCUS_REVISION,
  data: {
    branchId,
    revisionId,
  },
});

describe("handleFocusRevision", () => {
  const throttledHandler = handleFocusRevision as ThrottledHandler;

  beforeEach(() => {
    vi.resetAllMocks();
    throttledHandler.cancel();
    vi.useFakeTimers();
    vi.advanceTimersByTime(200);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Should return early when event tagName does not match FOCUS_REVISION", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId: "branch-1" },
    };

    handleFocusRevision(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should return early when the current branch's revisions are not loaded", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: { local: [], remote: [] },
        currentBranchId: "branch-1",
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
          remote: {},
        },
        revisionsLoaded: {
          local: {
            "branch-1": false,
          },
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should dispatch setFocusTarget for the current branch while other branches are still loading", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: LoreBranchLocation.LOCAL,
              id: "branch-1",
              name: "main",
              category: "default",
              latest: "abc123",
              stack: [],
              creator: "user-1",
              created: 1700000000,
              isCurrent: true,
              archived: false,
            },
          ],
          remote: [],
        },
        currentBranchId: "branch-1",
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
          local: { "branch-1": true, "branch-2": false },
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setFocusTarget({ revisionId: "rev-1", branchId: "branch-1" })
    );
  });

  it("Should return early when no branches have loaded revisions", () => {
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should return early and warn when branchId is empty", () => {
    const consoleWarnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: { local: {}, remote: {} },
        revisionsLoaded: { local: { "branch-1": true }, remote: {} },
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
    const event = createFocusRevisionEvent("", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[FocusRevision] Invalid branchId: empty or whitespace"
    );

    consoleWarnSpy.mockRestore();
  });

  it("Should return early and warn when branchId is whitespace", () => {
    const consoleWarnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: { local: {}, remote: {} },
        revisionsLoaded: { local: { "branch-1": true }, remote: {} },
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
    const event = createFocusRevisionEvent("   ", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[FocusRevision] Invalid branchId: empty or whitespace"
    );

    consoleWarnSpy.mockRestore();
  });

  it("Should return early and warn when revisionId is empty", () => {
    const consoleWarnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: { local: {}, remote: {} },
        revisionsLoaded: { local: { "branch-1": true }, remote: {} },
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
    const event = createFocusRevisionEvent("branch-1", "");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[FocusRevision] Invalid revisionId: empty or whitespace"
    );

    consoleWarnSpy.mockRestore();
  });

  it("Should return early and warn when revisionId is whitespace", () => {
    const consoleWarnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const storeApi = createMockStoreApi({
      revisionsSlice: {
        repositoryId: null,
        list: { local: {}, remote: {} },
        revisionsLoaded: { local: { "branch-1": true }, remote: {} },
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
    const event = createFocusRevisionEvent("branch-1", "   ");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[FocusRevision] Invalid revisionId: empty or whitespace"
    );

    consoleWarnSpy.mockRestore();
  });

  it("Should dispatch setFocusTarget when revision exists", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: LoreBranchLocation.LOCAL,
              id: "branch-1",
              name: "main",
              category: "default",
              latest: "abc123",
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
          local: {
            "branch-1": true,
          },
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setFocusTarget({ revisionId: "rev-1", branchId: "branch-1" })
    );
  });

  it("Should arm pending focus without requesting history when the revision is not loaded", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: LoreBranchLocation.LOCAL,
              id: "branch-1",
              name: "main",
              category: "default",
              latest: "abc123",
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
        list: { local: {}, remote: {} },
        revisionsLoaded: { local: { "branch-1": true }, remote: {} },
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

    const event = createFocusRevisionEvent("branch-1", "non-existent-rev");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: revisionHistoryRequested.type })
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setPendingFocus({ revisionId: "non-existent-rev", branchId: "branch-1" })
    );
  });

  it("Should dispatch branchInfoRequested when branch does not exist", () => {
    const storeApi = createMockStoreApi({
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
          local: {
            "branch-1": true,
          },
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

    const event = createFocusRevisionEvent("non-existent-branch", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchInfoRequested("non-existent-branch")
    );
  });

  it("Should dispatch both setFocusTarget and branchInfoRequested when revision exists but branch does not", () => {
    const storeApi = createMockStoreApi({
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
          local: {
            "branch-1": true,
          },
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

    const event = createFocusRevisionEvent("non-existent-branch", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setFocusTarget({ revisionId: "rev-1", branchId: "non-existent-branch" })
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchInfoRequested("non-existent-branch")
    );
  });

  it("Should not dispatch branchInfoRequested when branch exists in remote list", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [],
          remote: [
            {
              location: LoreBranchLocation.REMOTE,
              id: "branch-1",
              name: "main",
              category: "default",
              latest: "abc123",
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
          local: {
            "branch-1": true,
          },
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setFocusTarget({ revisionId: "rev-1", branchId: "branch-1" })
    );
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("branch-1")
    );
  });

  it("Should not dispatch branchInfoRequested when the focused branch is archived", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: { local: [], remote: [] },
        currentBranchId: null,
        archivedBranches: {
          "branch-1": {
            location: LoreBranchLocation.REMOTE,
            id: "branch-1",
            name: "feature",
            category: "default",
            latest: "abc123",
            stack: [],
            creator: "user-1",
            created: 1700000000,
            isCurrent: false,
            archived: false,
          },
        },
        revealedArchivedBranchIds: ["branch-1"],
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
          local: { "branch-1": true },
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

    const event = createFocusRevisionEvent("branch-1", "rev-1");

    handleFocusRevision(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("branch-1")
    );
  });

  describe("throttle behavior", () => {
    it("Should be a throttled function with cancel and flush methods", () => {
      expect(typeof handleFocusRevision).toBe("function");
      expect(typeof throttledHandler.cancel).toBe("function");
      expect(typeof throttledHandler.flush).toBe("function");
    });

    it("Should run the first call at once and the newest call of a burst when the window closes", () => {
      const storeApi = createMockStoreApi({
        branchesSlice: {
          list: {
            local: [
              {
                location: LoreBranchLocation.LOCAL,
                id: "branch-1",
                name: "main",
                category: "default",
                latest: "abc123",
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
                "rev-2": {
                  revision: "rev-2",
                  revisionNumber: 2,
                  parent: ["rev-1", ""],
                  metadata: {
                    timestamp: 1700000001,
                    message: "test 2",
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
            local: {
              "branch-1": true,
            },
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

      const event1 = createFocusRevisionEvent("branch-1", "rev-1");
      const event2 = createFocusRevisionEvent("branch-1", "rev-2");

      handleFocusRevision(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(1);
      expect(storeApi.dispatch).toHaveBeenCalledWith(
        setFocusTarget({ revisionId: "rev-1", branchId: "branch-1" })
      );

      handleFocusRevision(event1, storeApi);
      handleFocusRevision(event2, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(200);

      expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
      expect(storeApi.dispatch).toHaveBeenLastCalledWith(
        setFocusTarget({ revisionId: "rev-2", branchId: "branch-1" })
      );

      // A second store's handler keeps its own window: inside this one's,
      // its first call still runs at once.
      handleFocusRevision(event1, storeApi);
      handleFocusRevision(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(3);
      createFocusRevisionHandler()(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(4);
    });
  });
});
