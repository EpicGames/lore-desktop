// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { selectAllBranchesFullyLoaded } from "./selectAllBranchesFullyLoaded";

import type { HiddenArchivedParents } from "../../utils/hiddenArchivedParentWalks";
import type { IRevisionData } from "../slices/revisionsSlice";
import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const ZEROS = "0".repeat(64);

const copy = (
  location: LoreBranchLocation,
  id: string,
  latest: string,
  forkPoint?: string
): LoreBranchListEntryEventData =>
  ({
    id,
    location,
    name: id,
    category: "default",
    latest,
    stack: forkPoint ? [{ revision: forkPoint, branch: "main" }] : [],
    creator: "u1",
    created: 1,
    isCurrent: false,
  }) as LoreBranchListEntryEventData;

const rev = (parent: string) =>
  ({ parent: [parent, ""], metadata: { timestamp: 1 } }) as IRevisionData;

const createState = (
  branchList: {
    local: LoreBranchListEntryEventData[];
    remote: LoreBranchListEntryEventData[];
  },
  revisions: {
    local?: Record<string, Record<string, IRevisionData>>;
    remote?: Record<string, Record<string, IRevisionData>>;
  } = {},
  archived: {
    archivedBranches?: Record<string, LoreBranchListEntryEventData>;
    revealedArchivedBranchIds?: string[];
    hiddenArchivedParents?: HiddenArchivedParents;
    parentResolutionRevisions?: Record<string, IRevisionData>;
  } = {}
): RootState =>
  ({
    branchesSlice: {
      list: branchList,
      currentBranchId: null,
      archivedBranches: archived.archivedBranches ?? {},
      revealedArchivedBranchIds: archived.revealedArchivedBranchIds ?? [],
      hiddenArchivedParents: archived.hiddenArchivedParents ?? {},
    },
    revisionsSlice: {
      list: { local: revisions.local ?? {}, remote: revisions.remote ?? {} },
      parentResolutionRevisions: archived.parentResolutionRevisions ?? {},
    },
  }) as unknown as RootState;

const edgeOnly = (branch: string, parent: string) =>
  ({
    parent: [parent, ""],
    metadata: { branch, timestamp: 1 },
  }) as IRevisionData;

describe("selectAllBranchesFullyLoaded", () => {
  it("returns false when no branches exist", () => {
    expect(
      selectAllBranchesFullyLoaded(createState({ local: [], remote: [] }))
    ).toBe(false);
  });

  it("returns false while a copy's loaded chain has not reached its fork point", () => {
    const state = createState(
      {
        local: [
          copy(LoreBranchLocation.LOCAL, "main", "m2"),
          copy(LoreBranchLocation.LOCAL, "feat", "f2", "m1"),
        ],
        remote: [],
      },
      {
        local: {
          main: { m2: rev("m1"), m1: rev(ZEROS) },
          feat: { f2: rev("f1") },
        },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(false);
  });

  it("returns true when every copy's chain ends at its fork point or the root", () => {
    const state = createState(
      {
        local: [
          copy(LoreBranchLocation.LOCAL, "main", "m2"),
          copy(LoreBranchLocation.LOCAL, "feat", "f2", "m1"),
        ],
        remote: [],
      },
      {
        local: {
          main: { m2: rev("m1"), m1: rev(ZEROS) },
          feat: { f2: rev("f1"), f1: rev("m1") },
        },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("judges local and remote copies independently", () => {
    const state = createState(
      {
        local: [copy(LoreBranchLocation.LOCAL, "main", "m1")],
        remote: [copy(LoreBranchLocation.REMOTE, "feat", "f1", "m1")],
      },
      {
        local: { main: { m1: rev(ZEROS) } },
        remote: { feat: { f1: rev("m1") } },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("returns false when the local copy is complete but the remote copy's tip is not loaded", () => {
    const state = createState(
      {
        local: [copy(LoreBranchLocation.LOCAL, "feat", "a", "fork")],
        remote: [copy(LoreBranchLocation.REMOTE, "feat", "d", "fork")],
      },
      { local: { feat: { a: rev("fork") } } }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(false);
  });

  it("returns true once the remote-only revisions connect down to the local copy's chain", () => {
    const state = createState(
      {
        local: [copy(LoreBranchLocation.LOCAL, "feat", "a", "fork")],
        remote: [copy(LoreBranchLocation.REMOTE, "feat", "d", "fork")],
      },
      {
        local: { feat: { a: rev("fork") } },
        remote: { feat: { d: rev("c"), c: rev("b"), b: rev("a") } },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("treats a copy whose tip is the fork point as complete without revisions", () => {
    const state = createState(
      {
        local: [copy(LoreBranchLocation.LOCAL, "feat", "fork", "fork")],
        remote: [copy(LoreBranchLocation.REMOTE, "feat", "d", "fork")],
      },
      { remote: { feat: { d: rev("fork") } } }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("treats a legacy all-zero tip with nothing loaded as complete", () => {
    const state = createState(
      {
        local: [copy(LoreBranchLocation.LOCAL, "feat", ZEROS, "fork")],
        remote: [copy(LoreBranchLocation.REMOTE, "feat", "d", "fork")],
      },
      { remote: { feat: { d: rev("fork") } } }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("returns false while a revealed archived branch's remote chain has not reached its fork point", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      {
        local: { main: { m1: rev(ZEROS) } },
        remote: { old: { o2: rev("o1") } },
      },
      {
        archivedBranches: {
          old: copy(LoreBranchLocation.REMOTE, "old", "o2", "m1"),
        },
        revealedArchivedBranchIds: ["old"],
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(false);
  });

  it("returns true once a revealed archived branch's remote chain reaches its fork point", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      {
        local: { main: { m1: rev(ZEROS) } },
        remote: { old: { o2: rev("o1"), o1: rev("m1") } },
      },
      {
        archivedBranches: {
          old: copy(LoreBranchLocation.REMOTE, "old", "o2", "m1"),
        },
        revealedArchivedBranchIds: ["old"],
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("returns false while a hidden archived merge parent's edge-only chain has not reached its fork point", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      { local: { main: { m1: rev(ZEROS) } } },
      {
        archivedBranches: {
          hidden: copy(LoreBranchLocation.REMOTE, "hidden", "h3", "m1"),
        },
        hiddenArchivedParents: {
          hidden: [{ revisionId: "h2", onlyRemote: true }],
        },
        parentResolutionRevisions: { h2: edgeOnly("hidden", "h1") },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(false);
  });

  it("returns true once a hidden archived merge parent's edge-only chain reaches its fork point", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      { local: { main: { m1: rev(ZEROS) } } },
      {
        archivedBranches: {
          hidden: copy(LoreBranchLocation.REMOTE, "hidden", "h3", "m1"),
        },
        hiddenArchivedParents: {
          hidden: [{ revisionId: "h2", onlyRemote: true }],
        },
        parentResolutionRevisions: {
          h2: edgeOnly("hidden", "h1"),
          h1: edgeOnly("hidden", "m1"),
        },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("leaves a revealed merge parent to its lane and skips one without archived metadata", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      {
        local: { main: { m1: rev(ZEROS) } },
        remote: { shown: { s2: rev("s1"), s1: rev("m1") } },
      },
      {
        archivedBranches: {
          shown: copy(LoreBranchLocation.REMOTE, "shown", "s2", "m1"),
        },
        revealedArchivedBranchIds: ["shown"],
        hiddenArchivedParents: {
          shown: [{ revisionId: "s2", onlyRemote: true }],
          unknown: [{ revisionId: "u1", onlyRemote: true }],
        },
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });

  it("ignores hidden archived branches and revealed empty archives", () => {
    const state = createState(
      { local: [copy(LoreBranchLocation.LOCAL, "main", "m1")], remote: [] },
      { local: { main: { m1: rev(ZEROS) } } },
      {
        archivedBranches: {
          hidden: copy(LoreBranchLocation.REMOTE, "hidden", "h2", "m1"),
          empty: copy(LoreBranchLocation.REMOTE, "empty", "m1", "m1"),
        },
        revealedArchivedBranchIds: ["empty"],
      }
    );
    expect(selectAllBranchesFullyLoaded(state)).toBe(true);
  });
});
