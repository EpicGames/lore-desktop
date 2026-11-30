// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { vi } from "vitest";

import { handleBranchSwitched } from "./branchSwitched";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import { branchInfoRequested } from "../../actions/branchList";
import { setCurrentBranchId } from "../../slices/branchesSlice";
import { setCurrentRevision } from "../../slices/revisionsSlice";

import type { PlatformEvent } from "../../../types/platformEvents";

const createBranchSwitchedEvent = (
  branchId: string,
  revisionId: string
): PlatformEvent => ({
  tagName: PlatformEventTag.BRANCH_SWITCHED,
  data: {
    branchId,
    revisionId,
  },
});

describe("handleBranchSwitched", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("Should return early when event tagName does not match BRANCH_SWITCHED", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId: "branch-1" },
    };

    handleBranchSwitched(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should return early when switching to the same branch", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [],
          remote: [],
        },
        currentBranchId: "current-branch",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("current-branch", "rev-1");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should dispatch setCurrentBranchId and setCurrentRevision when switching branches", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: LoreBranchLocation.LOCAL,
              id: "new-branch",
              name: "feature",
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
        currentBranchId: "old-branch",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("new-branch", "new-rev");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentBranchId("new-branch")
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentRevision("new-rev")
    );
  });

  it("Should also dispatch branchInfoRequested when branch does not exist", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [],
          remote: [],
        },
        currentBranchId: "old-branch",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("new-branch", "new-rev");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(3);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentBranchId("new-branch")
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentRevision("new-rev")
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchInfoRequested("new-branch")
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
              id: "new-branch",
              name: "feature",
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
        currentBranchId: "old-branch",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("new-branch", "new-rev");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("new-branch")
    );
  });

  it("Should not dispatch branchInfoRequested when the target branch is archived", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: { local: [], remote: [] },
        currentBranchId: "old-branch",
        archivedBranches: {
          "new-branch": {
            location: LoreBranchLocation.REMOTE,
            id: "new-branch",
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
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("new-branch", "new-rev");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("new-branch")
    );
  });

  it("Should dispatch actions when switching from null currentBranchId", () => {
    const storeApi = createMockStoreApi({
      branchesSlice: {
        list: {
          local: [
            {
              location: LoreBranchLocation.LOCAL,
              id: "new-branch",
              name: "feature",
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
        viewedBranchId: null,
      },
    });

    const event = createBranchSwitchedEvent("new-branch", "new-rev");

    handleBranchSwitched(event, storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentBranchId("new-branch")
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      setCurrentRevision("new-rev")
    );
  });
});
