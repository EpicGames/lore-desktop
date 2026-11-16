// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAutoRevealMiddleware } from "./autoRevealMiddleware";
import { branchListRequested } from "../actions/branchList";
import { revealArchivedBranches } from "../slices/branchesSlice";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { Store } from "@reduxjs/toolkit";

interface IMockBranchesSlice {
  currentBranchId: string | null;
  archivedBranches: Record<string, LoreBranchListEntryEventData>;
  list: {
    local: LoreBranchListEntryEventData[];
    remote: LoreBranchListEntryEventData[];
  };
}

interface IMockState {
  branchesSlice: IMockBranchesSlice;
}

const createMockState = (
  overrides: Partial<IMockBranchesSlice> = {}
): IMockState => ({
  branchesSlice: {
    currentBranchId: null,
    archivedBranches: {},
    list: { local: [], remote: [] },
    ...overrides,
  },
});

const archivedEntry = (id: string): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.REMOTE,
  id,
  name: id,
  category: "default",
  latest: `${id}-latest`,
  stack: [],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: false,
});

const activeEntry = (id: string): LoreBranchListEntryEventData =>
  archivedEntry(id);

const personalEntry = (
  id: string,
  trackedParentId: string
): LoreBranchListEntryEventData => ({
  ...archivedEntry(id),
  category: "personal",
  stack: [{ branch: trackedParentId, revision: `${trackedParentId}-rev` }],
});

describe("autoRevealMiddleware", () => {
  let storeMock: Pick<Store, "dispatch" | "getState">;
  let nextMock: ReturnType<typeof vi.fn>;
  let dispatchMock: ReturnType<typeof vi.fn>;
  let beforeState: IMockState;
  let afterState: IMockState;
  let phase: "before" | "after";
  let middleware: ReturnType<ReturnType<typeof createAutoRevealMiddleware>>;

  beforeEach(() => {
    vi.resetAllMocks();
    nextMock = vi.fn();
    dispatchMock = vi.fn();
    phase = "before";
    beforeState = createMockState();
    afterState = createMockState();
    storeMock = {
      dispatch: dispatchMock,
      getState: () => (phase === "before" ? beforeState : afterState),
    };
    nextMock.mockImplementation((action: unknown) => {
      phase = "after";
      return action;
    });
    middleware = createAutoRevealMiddleware()(
      storeMock as unknown as Parameters<
        ReturnType<typeof createAutoRevealMiddleware>
      >[0]
    );
  });

  const dispatchThrough = (action: { type: string }) => {
    phase = "before";
    middleware(nextMock)(action);
  };

  it("auto-reveals the synced archived branch on first sync", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });

    dispatchThrough({ type: "test/cold-start" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["b1"] })
    );
  });

  it("never dispatches hideArchivedBranches under any state transition", () => {
    beforeState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    afterState = createMockState({
      currentBranchId: null,
      archivedBranches: { b1: archivedEntry("b1") },
    });

    dispatchThrough({ type: "test/sync-away" });

    const hideCalls = dispatchMock.mock.calls.filter(
      (call) =>
        (call[0] as { type: string }).type ===
        "branchesSlice/hideArchivedBranches"
    );
    expect(hideCalls).toHaveLength(0);
  });

  it("does not auto-reveal if the synced branch is also in the active list (smooth-archive transient guard)", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
      list: { local: [activeEntry("b1")], remote: [] },
    });

    dispatchThrough({ type: "test/transient" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("does not auto-reveal if syncedBranchId is not in archivedBranches", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: {},
    });

    dispatchThrough({ type: "test/not-archived" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("does not re-reveal after user-hide (cache keeps the branch)", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    dispatchThrough({ type: "test/cold-start" });
    expect(dispatchMock).toHaveBeenCalledTimes(1);

    dispatchMock.mockClear();

    beforeState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: {
        b1: archivedEntry("b1"),
        other: archivedEntry("other"),
      },
    });
    dispatchThrough({ type: "test/unrelated-change" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("auto-reveals new archived target on sync change; leaves previous synced branch untouched", () => {
    afterState = createMockState({
      currentBranchId: "A",
      archivedBranches: {
        A: archivedEntry("A"),
        B: archivedEntry("B"),
      },
    });
    dispatchThrough({ type: "test/sync-to-A" });
    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["A"] })
    );

    dispatchMock.mockClear();
    beforeState = createMockState({
      currentBranchId: "A",
      archivedBranches: {
        A: archivedEntry("A"),
        B: archivedEntry("B"),
      },
    });
    afterState = createMockState({
      currentBranchId: "B",
      archivedBranches: {
        A: archivedEntry("A"),
        B: archivedEntry("B"),
      },
    });
    dispatchThrough({ type: "test/sync-to-B" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["B"] })
    );
    expect(dispatchMock).toHaveBeenCalledTimes(1);
  });

  it("is a no-op when syncing back to a previously-auto-revealed branch", () => {
    afterState = createMockState({
      currentBranchId: "A",
      archivedBranches: { A: archivedEntry("A") },
    });
    dispatchThrough({ type: "test/sync-to-A" });
    dispatchMock.mockClear();

    beforeState = createMockState({
      currentBranchId: "A",
      archivedBranches: { A: archivedEntry("A") },
    });
    afterState = createMockState({
      currentBranchId: null,
      archivedBranches: { A: archivedEntry("A") },
    });
    dispatchThrough({ type: "test/sync-away" });

    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "A",
      archivedBranches: { A: archivedEntry("A") },
    });
    dispatchThrough({ type: "test/sync-back-to-A" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("does not auto-reveal when sync moves to a non-archived branch", () => {
    afterState = createMockState({
      currentBranchId: "active",
      archivedBranches: {},
      list: { local: [activeEntry("active")], remote: [] },
    });

    dispatchThrough({ type: "test/sync-to-active" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("clears the cache on branchListRequested so the same branch can auto-reveal again after a reset", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    dispatchThrough({ type: "test/cold-start" });
    dispatchMock.mockClear();

    beforeState = afterState;
    afterState = createMockState();
    dispatchThrough(branchListRequested());
    expect(dispatchMock).not.toHaveBeenCalled();

    beforeState = createMockState();
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    dispatchThrough({ type: "test/cold-start-again" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["b1"] })
    );
  });

  it("removes a branch from the cache when it leaves archivedBranches so re-archive can auto-reveal again", () => {
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    dispatchThrough({ type: "test/cold-start" });
    dispatchMock.mockClear();

    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: {},
    });
    dispatchThrough({ type: "test/restore-clears-archived" });
    expect(dispatchMock).not.toHaveBeenCalled();

    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
    });
    dispatchThrough({ type: "test/re-archive" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["b1"] })
    );
  });

  it("is a no-op when the tracked slices did not change", () => {
    const shared = {
      currentBranchId: "b1",
      archivedBranches: { b1: archivedEntry("b1") },
      list: { local: [], remote: [] },
    };
    beforeState = { branchesSlice: shared };
    afterState = { branchesSlice: shared };

    dispatchThrough({ type: "test/unrelated" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("auto-reveals the tracked non-personal parent when the user is on a personal branch and the parent is archived", () => {
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: { tracked: archivedEntry("tracked") },
      list: { local: [personalEntry("personal-1", "tracked")], remote: [] },
    });

    dispatchThrough({ type: "test/cross-user-archive-of-tracked" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["tracked"] })
    );
  });

  it("does not auto-reveal when the tracked parent of the personal branch is still active", () => {
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: {},
      list: {
        local: [personalEntry("personal-1", "tracked"), activeEntry("tracked")],
        remote: [],
      },
    });

    dispatchThrough({ type: "test/personal-with-active-parent" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("respects the user-Hide cache when the tracked parent was the auto-revealed branch", () => {
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: { tracked: archivedEntry("tracked") },
      list: { local: [personalEntry("personal-1", "tracked")], remote: [] },
    });
    dispatchThrough({ type: "test/cross-user-archive" });
    expect(dispatchMock).toHaveBeenCalledTimes(1);

    dispatchMock.mockClear();
    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: {
        tracked: archivedEntry("tracked"),
        other: archivedEntry("other"),
      },
      list: { local: [personalEntry("personal-1", "tracked")], remote: [] },
    });
    dispatchThrough({ type: "test/unrelated-archive-state-change" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("walks past nested personal ancestors to the first non-personal parent", () => {
    afterState = createMockState({
      currentBranchId: "personal-leaf",
      archivedBranches: { tracked: archivedEntry("tracked") },
      list: {
        local: [
          personalEntry("personal-leaf", "personal-mid"),
          personalEntry("personal-mid", "tracked"),
        ],
        remote: [],
      },
    });

    dispatchThrough({ type: "test/nested-personal" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["tracked"] })
    );
  });

  it("synced-in-middle: reveals only the directly-synced branch (cardinality 1, no propagation up archived ancestors)", () => {
    afterState = createMockState({
      currentBranchId: "archive-c",
      archivedBranches: {
        "archive-b": archivedEntry("archive-b"),
        "archive-c": archivedEntry("archive-c"),
        "archive-d": archivedEntry("archive-d"),
      },
    });

    dispatchThrough({ type: "test/synced-in-middle-cold-start" });

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["archive-c"] })
    );
  });

  it("releases the cache entry for the tracked branch when it leaves archivedBranches and re-auto-reveals on re-archive", () => {
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: { tracked: archivedEntry("tracked") },
      list: { local: [personalEntry("personal-1", "tracked")], remote: [] },
    });
    dispatchThrough({ type: "test/initial-archive" });
    dispatchMock.mockClear();

    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: {},
      list: {
        local: [personalEntry("personal-1", "tracked"), activeEntry("tracked")],
        remote: [],
      },
    });
    dispatchThrough({ type: "test/restore-clears-archived" });
    expect(dispatchMock).not.toHaveBeenCalled();

    beforeState = afterState;
    afterState = createMockState({
      currentBranchId: "personal-1",
      archivedBranches: { tracked: archivedEntry("tracked") },
      list: { local: [personalEntry("personal-1", "tracked")], remote: [] },
    });
    dispatchThrough({ type: "test/re-archive" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revealArchivedBranches({ branchIds: ["tracked"] })
    );
  });
});
