// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createArchiveVisibilityMiddleware } from "./archiveVisibilityMiddleware";
import { archivedBranchesVisibilityChanged } from "../actions/archiveVisibility";
import { revisionHistoryRequested } from "../actions/revisionHistory";
import {
  archivedBranchInfoReceived,
  visibleArchivedBranchesReceived,
} from "../slices/branchesSlice";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { Store } from "@reduxjs/toolkit";

interface IMockBranchesSlice {
  archivedBranches: Record<string, LoreBranchListEntryEventData>;
  revealedArchivedBranchIds: string[];
  pendingVisibleArchivedBranchIds: string[];
  hiddenArchivedParents: Record<
    string,
    Array<{ revisionId: string; onlyRemote: boolean }>
  >;
}

interface IMockState {
  branchesSlice: IMockBranchesSlice;
}

const createMockState = (
  overrides: Partial<IMockBranchesSlice> = {}
): IMockState => ({
  branchesSlice: {
    archivedBranches: {},
    revealedArchivedBranchIds: [],
    pendingVisibleArchivedBranchIds: [],
    hiddenArchivedParents: {},
    ...overrides,
  },
});

const archivedEntry = (overrides: {
  id: string;
  name: string;
  latest: string;
  branchPointRevisionId?: string;
  created?: number;
}): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.REMOTE,
  id: overrides.id,
  name: overrides.name,
  category: "default",
  latest: overrides.latest,
  stack: overrides.branchPointRevisionId
    ? [{ branch: "", revision: overrides.branchPointRevisionId }]
    : [],
  creator: "user-1",
  created: overrides.created ?? 1,
  isCurrent: false,
  archived: false,
});

describe("archiveVisibilityMiddleware", () => {
  let storeMock: Pick<Store, "dispatch" | "getState">;
  let nextMock: ReturnType<typeof vi.fn>;
  let dispatchMock: ReturnType<typeof vi.fn>;
  let beforeState: IMockState;
  let afterState: IMockState;
  let phase: "before" | "after";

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
      // Middleware reads state before and after next(); flip on next() so
      // the second getState() returns post-reducer state.
      phase = "after";
      return action;
    });
  });

  const dispatchThrough = (action: { type: string }) => {
    const middleware = createArchiveVisibilityMiddleware();
    middleware(storeMock)(nextMock)(action);
  };

  it("dispatches archivedBranchesVisibilityChanged and REVISION_HISTORY when a branch enters R", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough({ type: "test/reveal" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: [], shown: ["b1"] })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      revisionHistoryRequested({
        branchId: "b1",
        revisionId: "rev-latest",
        onlyRemote: true,
      })
    );
  });

  it("dispatches archivedBranchesVisibilityChanged and NO REVISION_HISTORY when a branch leaves R", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });
    afterState = createMockState({ archivedBranches: archived });

    dispatchThrough({ type: "test/hide" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: ["b1"], shown: [] })
    );
    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        type: revisionHistoryRequested.type,
      })
    );
  });

  it("includes both additions and removals in the diff across a switch from A to B", () => {
    const archived = {
      A: archivedEntry({
        id: "A",
        name: "A",
        branchPointRevisionId: "rev-a",
        created: 1,
        latest: "rev-a-latest",
      }),
      B: archivedEntry({
        id: "B",
        name: "B",
        branchPointRevisionId: "rev-b",
        created: 2,
        latest: "rev-b-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["A"],
    });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["B"],
    });

    dispatchThrough({ type: "test/switch" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: ["A"], shown: ["B"] })
    );
  });

  it("emits no diff entry for branches whose membership in R did not change", () => {
    const archived = {
      A: archivedEntry({
        id: "A",
        name: "A",
        branchPointRevisionId: "rev-a",
        created: 1,
        latest: "rev-a-latest",
      }),
      B: archivedEntry({
        id: "B",
        name: "B",
        branchPointRevisionId: "rev-b",
        created: 2,
        latest: "rev-b-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["A"],
    });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["A", "B"],
    });

    dispatchThrough({ type: "test/add-b" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: [], shown: ["B"] })
    );
  });

  it("issues a REVISION_HISTORY per newly-shown branch when multiple branches are added at once", () => {
    const archived = {
      A: archivedEntry({
        id: "A",
        name: "A",
        branchPointRevisionId: "rev-a",
        latest: "rev-a-latest",
      }),
      B: archivedEntry({
        id: "B",
        name: "B",
        branchPointRevisionId: "rev-b",
        latest: "rev-b-latest",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["A", "B"],
    });

    dispatchThrough({ type: "test/reveal-many" });

    expect(dispatchMock).toHaveBeenCalledWith(
      revisionHistoryRequested({
        branchId: "A",
        revisionId: "rev-a-latest",
        onlyRemote: true,
      })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      revisionHistoryRequested({
        branchId: "B",
        revisionId: "rev-b-latest",
        onlyRemote: true,
      })
    );
  });

  it("is a no-op when R is unchanged", () => {
    beforeState = createMockState();
    afterState = createMockState();

    dispatchThrough({ type: "test/unrelated" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("omits restored branches from `hidden` so no setArchivedBranchVisibility(false) leaks on restore", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });
    afterState = createMockState({
      archivedBranches: {},
      revealedArchivedBranchIds: [],
    });

    dispatchThrough({ type: "test/restore" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("emits hidden only for branches still archived when restore and user-hide coincide", () => {
    const beforeArchived = {
      restored: archivedEntry({
        id: "restored",
        name: "restored",
        branchPointRevisionId: "rev-a",
        latest: "rev-a-latest",
      }),
      hiddenByUser: archivedEntry({
        id: "hiddenByUser",
        name: "hiddenByUser",
        branchPointRevisionId: "rev-b",
        latest: "rev-b-latest",
      }),
    };
    const afterArchived = {
      hiddenByUser: beforeArchived.hiddenByUser,
    };
    beforeState = createMockState({
      archivedBranches: beforeArchived,
      revealedArchivedBranchIds: ["restored", "hiddenByUser"],
    });
    afterState = createMockState({
      archivedBranches: afterArchived,
      revealedArchivedBranchIds: [],
    });

    dispatchThrough({ type: "test/restore-and-hide" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: ["hiddenByUser"], shown: [] })
    );
  });

  it("does not dispatch REVISION_HISTORY for an empty archive whose latest is its branch point", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-on-parent",
        latest: "rev-on-parent",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough({ type: "test/reveal" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: [], shown: ["b1"] })
    );
    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: revisionHistoryRequested.type })
    );
  });

  it("does not dispatch REVISION_HISTORY when archived metadata lacks a latest revision", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough({ type: "test/reveal" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: [], shown: ["b1"] })
    );
    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        type: revisionHistoryRequested.type,
      })
    );
  });

  it("does not echo archivedBranchesVisibilityChanged on visibleArchivedBranchesReceived that reveals a known branch, but does fetch revisions", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough(visibleArchivedBranchesReceived({ branchIds: ["b1"] }));

    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: archivedBranchesVisibilityChanged.type })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      revisionHistoryRequested({
        branchId: "b1",
        revisionId: "rev-latest",
        onlyRemote: true,
      })
    );
  });

  it("does not echo archivedBranchesVisibilityChanged on visibleArchivedBranchesReceived that drops a previously-revealed branch", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });
    afterState = createMockState({ archivedBranches: archived });

    dispatchThrough(visibleArchivedBranchesReceived({ branchIds: [] }));

    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: archivedBranchesVisibilityChanged.type })
    );
  });

  it("does not echo archivedBranchesVisibilityChanged on archivedBranchInfoReceived that promotes a pending branch, but does fetch revisions", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({ archivedBranches: {} });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough(archivedBranchInfoReceived(archived.b1));

    expect(dispatchMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: archivedBranchesVisibilityChanged.type })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      revisionHistoryRequested({
        branchId: "b1",
        revisionId: "rev-latest",
        onlyRemote: true,
      })
    );
  });

  it("still echoes archivedBranchesVisibilityChanged for user-driven revealArchivedBranches", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({ archivedBranches: archived });
    afterState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });

    dispatchThrough({ type: "branchesSlice/revealArchivedBranches" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: [], shown: ["b1"] })
    );
  });

  it("still echoes archivedBranchesVisibilityChanged for hideArchivedBranches", () => {
    const archived = {
      b1: archivedEntry({
        id: "b1",
        name: "feature",
        branchPointRevisionId: "rev-1",
        latest: "rev-latest",
      }),
    };
    beforeState = createMockState({
      archivedBranches: archived,
      revealedArchivedBranchIds: ["b1"],
    });
    afterState = createMockState({ archivedBranches: archived });

    dispatchThrough({ type: "branchesSlice/hideArchivedBranches" });

    expect(dispatchMock).toHaveBeenCalledWith(
      archivedBranchesVisibilityChanged({ hidden: ["b1"], shown: [] })
    );
  });
});
