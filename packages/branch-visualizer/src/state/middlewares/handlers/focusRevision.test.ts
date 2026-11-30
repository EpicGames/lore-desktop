// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { vi } from "vitest";

import { createFocusRevisionHandler } from "./focusRevision";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  unlistedBranchResolveRequested,
} from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import {
  revealArchivedBranches,
  viewedBranchChanged,
} from "../../slices/branchesSlice";
import { focusRequested } from "../../slices/revisionsSlice";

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
  data: { branchId, revisionId },
});

const listedBranch = (id: string) => ({
  location: LoreBranchLocation.LOCAL,
  id,
  name: id,
  category: "default",
  latest: "abc123",
  stack: [],
  creator: "user-1",
  created: 1700000000,
  isCurrent: false,
  archived: false,
});

const storeWithBranches = (ids: string[]) => {
  const base = createMockStoreApi().getState();
  return createMockStoreApi({
    branchesSlice: {
      ...base.branchesSlice,
      list: { local: ids.map(listedBranch), remote: [] },
    },
  });
};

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

  it("ignores an event with another tagName", () => {
    const storeApi = createMockStoreApi();

    handleFocusRevision(
      {
        tagName: PlatformEventTag.BRANCH_CREATED,
        data: { branchId: "branch-1" },
      },
      storeApi
    );

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it.each(["", "   "])("warns and ignores branchId %j", (branchId) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const storeApi = createMockStoreApi();

    handleFocusRevision(createFocusRevisionEvent(branchId, "rev-1"), storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("queues a request even before the current branch is loaded", () => {
    const storeApi = storeWithBranches(["branch-1"]);

    handleFocusRevision(
      createFocusRevisionEvent("branch-1", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      focusRequested({
        branchId: "branch-1",
        revisionId: "rev-1",
      })
    );
  });

  it.each(["", "  "])(
    "turns revisionId %j into a branch-only request without a warning",
    (revisionId) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const storeApi = storeWithBranches(["branch-1"]);

      handleFocusRevision(
        createFocusRevisionEvent("branch-1", revisionId),
        storeApi
      );

      expect(storeApi.dispatch).toHaveBeenCalledWith(
        focusRequested({ branchId: "branch-1", revisionId: null })
      );
      expect(warn).not.toHaveBeenCalled();
    }
  );

  it("requests branch info for an unknown branch and never requests history", () => {
    const storeApi = createMockStoreApi();

    handleFocusRevision(
      createFocusRevisionEvent("branch-x", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      branchInfoRequested("branch-x")
    );
    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: revisionHistoryRequested.type })
    );
  });

  it("does not request branch info for a listed branch", () => {
    const storeApi = storeWithBranches(["branch-1"]);

    handleFocusRevision(
      createFocusRevisionEvent("branch-1", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("branch-1")
    );
  });

  it("does not request branch info for an archived branch", () => {
    const base = createMockStoreApi().getState();
    const storeApi = createMockStoreApi({
      branchesSlice: {
        ...base.branchesSlice,
        archivedBranches: { "branch-1": listedBranch("branch-1") },
        revealedArchivedBranchIds: ["branch-1"],
      },
    });

    handleFocusRevision(
      createFocusRevisionEvent("branch-1", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      branchInfoRequested("branch-1")
    );
  });

  it("sets the viewed branch for every accepted focus, before the request", () => {
    const storeApi = storeWithBranches(["branch-1"]);

    handleFocusRevision(createFocusRevisionEvent("branch-1", ""), storeApi);

    const dispatched = vi.mocked(storeApi.dispatch).mock.calls.map((c) => c[0]);
    expect(dispatched.slice(0, 2)).toEqual([
      viewedBranchChanged("branch-1"),
      focusRequested({ branchId: "branch-1", revisionId: null }),
    ]);
  });

  it("does not set the viewed branch for an empty branchId", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const storeApi = createMockStoreApi();

    handleFocusRevision(createFocusRevisionEvent(" ", "rev-1"), storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("resolves an unknown branch in local-only mode with the view source", () => {
    const base = createMockStoreApi().getState();
    const storeApi = createMockStoreApi({
      revisionsSlice: { ...base.revisionsSlice, remoteListExpected: false },
    });

    handleFocusRevision(
      createFocusRevisionEvent("branch-x", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).toHaveBeenCalledWith(
      unlistedBranchResolveRequested({ branchId: "branch-x", source: "view" })
    );
  });

  it("does not reveal an archived branch permanently in local-only mode", () => {
    const base = createMockStoreApi().getState();
    const storeApi = createMockStoreApi({
      branchesSlice: {
        ...base.branchesSlice,
        archivedBranches: { "branch-1": listedBranch("branch-1") },
      },
      revisionsSlice: { ...base.revisionsSlice, remoteListExpected: false },
    });

    handleFocusRevision(
      createFocusRevisionEvent("branch-1", "rev-1"),
      storeApi
    );

    expect(storeApi.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: revealArchivedBranches.type })
    );
    expect(storeApi.dispatch).toHaveBeenCalledWith(
      viewedBranchChanged("branch-1")
    );
  });

  describe("throttle behavior", () => {
    it("is a throttled function with cancel and flush methods", () => {
      expect(typeof handleFocusRevision).toBe("function");
      expect(typeof throttledHandler.cancel).toBe("function");
      expect(typeof throttledHandler.flush).toBe("function");
    });

    it("runs the first call at once and the newest call of a burst when the window closes", () => {
      const storeApi = storeWithBranches(["branch-1"]);
      const event1 = createFocusRevisionEvent("branch-1", "rev-1");
      const event2 = createFocusRevisionEvent("branch-1", "rev-2");

      handleFocusRevision(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(2);
      expect(storeApi.dispatch).toHaveBeenCalledWith(
        focusRequested({
          branchId: "branch-1",
          revisionId: "rev-1",
        })
      );

      handleFocusRevision(event1, storeApi);
      handleFocusRevision(event2, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(200);

      expect(storeApi.dispatch).toHaveBeenCalledTimes(4);
      expect(storeApi.dispatch).toHaveBeenLastCalledWith(
        focusRequested({
          branchId: "branch-1",
          revisionId: "rev-2",
        })
      );

      handleFocusRevision(event1, storeApi);
      handleFocusRevision(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(6);
      createFocusRevisionHandler()(event1, storeApi);
      expect(storeApi.dispatch).toHaveBeenCalledTimes(8);
    });
  });
});
