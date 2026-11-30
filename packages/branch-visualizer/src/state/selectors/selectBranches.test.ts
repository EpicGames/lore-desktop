// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, it, expect } from "vitest";

import {
  selectBranches,
  selectEmptyBranches,
  selectBranchById,
  selectCurrentBranchId,
  selectPushedRevisionsForCurrentBranch,
} from "./selectBranches";
import { BranchCategory } from "../../types/types";

import type { IRevisionData } from "../slices/revisionsSlice";
import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const createBranch = (
  overrides: Partial<LoreBranchListEntryEventData> = {}
): LoreBranchListEntryEventData => ({
  id: "branch-1",
  name: "main",
  category: "",
  latest: "rev-1",
  stack: [],
  creator: "user-1",
  created: 1000,
  isCurrent: false,
  location: LoreBranchLocation.LOCAL,
  archived: false,
  ...overrides,
});

const createState = (overrides: Partial<RootState> = {}): RootState =>
  ({
    branchesSlice: {
      list: { local: [], remote: [] },
      currentBranchId: null,
      archivedBranches: {},
      revealedArchivedBranchIds: [],
      pendingVisibleArchivedBranchIds: [],
      hiddenArchivedParents: {},
      layoutAnchorNodeId: null,
      viewedBranchId: null,
    },
    usersSlice: {
      list: {},
      currentUserId: null,
    },
    filtersSlice: {
      showAllPersonalBranches: false,
      shownPersonalBranchOwners: [],
    },
    revisionsSlice: {
      repositoryId: null,
      list: { local: {}, remote: {} },
      revisionsLoaded: { local: {}, remote: {} },
      parentRevisionsLoading: {},
      currentRevision: null,
      rewound: false,
      focusRequest: null,
      focusSeq: 0,
      progressiveLoadStatus: "idle",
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
    languageSlice: {
      language: "en",
      locale: "en",
      received: false,
    },
    ...overrides,
  }) as RootState;

describe("selectBranches filtering", () => {
  const nonPersonalBranch = createBranch({
    id: "np-1",
    name: "main",
    category: "",
    creator: "user-other",
  });

  const currentUserPersonalBranch = createBranch({
    id: "p-current",
    name: "personal-current",
    category: BranchCategory.PERSONAL,
    creator: "current-user",
    stack: [{ branch: "np-1", revision: "rev-1" }],
  });

  const otherUserPersonalBranch = createBranch({
    id: "p-other",
    name: "personal-other",
    category: BranchCategory.PERSONAL,
    creator: "user-alice",
    stack: [{ branch: "np-1", revision: "rev-1" }],
  });

  const thirdUserPersonalBranch = createBranch({
    id: "p-third",
    name: "personal-third",
    category: BranchCategory.PERSONAL,
    creator: "user-bob",
    stack: [{ branch: "np-1", revision: "rev-1" }],
  });

  it("Should always include non-personal branches", () => {
    const state = createState({
      branchesSlice: {
        list: { local: [nonPersonalBranch], remote: [] },
        currentBranchId: null,
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
      filtersSlice: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("np-1");
  });

  it("Should always include current user personal branches regardless of filter", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [currentUserPersonalBranch, otherUserPersonalBranch],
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
      usersSlice: {
        list: {},
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("p-current");
  });

  it("Should show all personal branches when showAllPersonalBranches is true", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            nonPersonalBranch,
            currentUserPersonalBranch,
            otherUserPersonalBranch,
            thirdUserPersonalBranch,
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
      usersSlice: {
        list: {},
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(4);
  });

  it("Should show only specified owners personal branches when showAllPersonalBranches is false", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            nonPersonalBranch,
            currentUserPersonalBranch,
            otherUserPersonalBranch,
            thirdUserPersonalBranch,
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
      usersSlice: {
        list: {},
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: ["user-alice"],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(3);
    const ids = result.map((b) => b.id);
    expect(ids).toContain("np-1");
    expect(ids).toContain("p-current");
    expect(ids).toContain("p-other");
    expect(ids).not.toContain("p-third");
  });

  it("Should hide all other personal branches when filter is false with empty owners", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            nonPersonalBranch,
            currentUserPersonalBranch,
            otherUserPersonalBranch,
            thirdUserPersonalBranch,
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
      usersSlice: {
        list: {},
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(2);
    const ids = result.map((b) => b.id);
    expect(ids).toContain("np-1");
    expect(ids).toContain("p-current");
  });

  it("Should hide all personal branches when currentUserId is null and filter is restrictive", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [nonPersonalBranch, otherUserPersonalBranch],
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
      usersSlice: {
        list: {},
        currentUserId: null,
      },
      filtersSlice: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("np-1");
  });
});

describe("selectBranches displayName", () => {
  it("uses branch name as displayName for non-personal branches", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [createBranch({ id: "b1", name: "main", category: "" })],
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

    const result = selectBranches(state);
    expect(result[0].displayName).toBe("main");
  });

  it("formats personal branch displayName with author name", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            createBranch({
              id: "p1",
              name: "personal-abcd",
              category: BranchCategory.PERSONAL,
              creator: "user-1",
              stack: [{ branch: "main", revision: "rev-1" }],
            }),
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
      usersSlice: {
        list: { "user-1": { name: "John Doe" } },
        currentUserId: "user-1",
      },
      filtersSlice: {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result[0].displayName).toBe("John Doe+abcd");
  });

  it("falls back to the unknown-user placeholder for personal branch when creator is unresolved", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            createBranch({
              id: "p1",
              name: "personal-efgh",
              category: BranchCategory.PERSONAL,
              creator: "unresolved-user",
              stack: [{ branch: "main", revision: "rev-1" }],
            }),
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
      usersSlice: {
        list: {},
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result[0].displayName).not.toBe("personal-efgh");
    expect(result[0].displayName).toBe("[Unknown user]+efgh");
  });

  it("formats personal branch displayName with author name when creator resolves", () => {
    const state = createState({
      branchesSlice: {
        list: {
          local: [
            createBranch({
              id: "p2",
              name: "personal-wxyz",
              category: BranchCategory.PERSONAL,
              creator: "user-alice",
              stack: [{ branch: "main", revision: "rev-1" }],
            }),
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
      usersSlice: {
        list: { "user-alice": { name: "Alice" } },
        currentUserId: "current-user",
      },
      filtersSlice: {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: [],
      },
    });

    const result = selectBranches(state);
    expect(result[0].displayName).toBe("Alice+wxyz");
  });

  it("recomputes when languageSlice.language changes, even with identical branch/user/filter state", () => {
    const branch = createBranch({
      id: "p1",
      name: "personal-abcd",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      stack: [{ branch: "main", revision: "rev-1" }],
    });
    const enState = createState({
      branchesSlice: {
        list: { local: [branch], remote: [] },
        currentBranchId: null,
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
      usersSlice: { list: {}, currentUserId: "current-user" },
      filtersSlice: {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: [],
      },
      languageSlice: { language: "en", locale: "en", received: true },
    });

    selectBranches(enState);
    const recomputationsBefore = selectBranches.recomputations();

    const frState = {
      ...enState,
      languageSlice: { language: "fr", locale: "fr", received: true },
    } as RootState;
    selectBranches(frState);

    expect(selectBranches.recomputations()).toBe(recomputationsBefore + 1);
  });
});

describe("selectEmptyBranches", () => {
  const createBranchEntry = (
    overrides: Partial<{
      id: string;
      name: string;
      category: string;
      latest: string;
      stack: Array<{ branch: string; revision: string }>;
      creator: string;
      created: number;
      isCurrent: boolean;
      location: LoreBranchLocation;
      displayName: string;
    }> = {}
  ) => ({
    id: "branch-1",
    name: "main",
    category: "",
    latest: "rev-1",
    stack: [],
    creator: "user-1",
    created: 1000,
    isCurrent: false,
    location: LoreBranchLocation.LOCAL,
    displayName: "main",
    archived: false,
    ...overrides,
  });

  it("returns empty array when no branches exist", () => {
    const branches: ReturnType<typeof createBranchEntry>[] = [];
    const revisions = { local: {}, remote: {} };
    const revisionsLoaded = { local: {}, remote: {} };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toEqual([]);
  });

  it("returns empty array when branch revisions not yet loaded", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.LOCAL }),
    ];
    const revisions = { local: {}, remote: {} };
    const revisionsLoaded = { local: { b1: false }, remote: {} };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toEqual([]);
  });

  it("returns branch when loaded and has no revisions", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.LOCAL }),
    ];
    const revisions = { local: {}, remote: {} };
    const revisionsLoaded = { local: { b1: true }, remote: {} };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("b1");
  });

  it("excludes branch when it has local revisions", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.LOCAL }),
    ];
    const revisions = {
      local: { b1: { "rev-1": {} as IRevisionData } },
      remote: {},
    };
    const revisionsLoaded = { local: { b1: true }, remote: {} };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toEqual([]);
  });

  it("excludes branch when it has remote revisions", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.LOCAL }),
    ];
    const revisions = {
      local: {},
      remote: { b1: { "rev-1": {} as IRevisionData } },
    };
    const revisionsLoaded = { local: { b1: true }, remote: {} };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toEqual([]);
  });

  it("handles remote branches correctly", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.REMOTE }),
    ];
    const revisions = { local: {}, remote: {} };
    const revisionsLoaded = { local: {}, remote: { b1: true } };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("b1");
  });

  it("returns multiple empty branches", () => {
    const branches = [
      createBranchEntry({ id: "b1", location: LoreBranchLocation.LOCAL }),
      createBranchEntry({ id: "b2", location: LoreBranchLocation.REMOTE }),
    ];
    const revisions = { local: {}, remote: {} };
    const revisionsLoaded = { local: { b1: true }, remote: { b2: true } };

    const result = selectEmptyBranches.resultFunc(
      branches,
      revisions,
      revisionsLoaded,
      {},
      []
    );
    expect(result).toHaveLength(2);
  });

  it("includes revealed archived empty branches", () => {
    const archivedEmpty = createBranchEntry({
      id: "archived-empty",
      location: LoreBranchLocation.REMOTE,
    });
    archivedEmpty.latest = "fork-rev";
    archivedEmpty.stack = [{ branch: "parent", revision: "fork-rev" }];
    const archivedNonEmpty = createBranchEntry({
      id: "archived-nonempty",
      location: LoreBranchLocation.REMOTE,
    });
    archivedNonEmpty.latest = "tip-rev";
    archivedNonEmpty.stack = [{ branch: "parent", revision: "fork-rev" }];
    const result = selectEmptyBranches.resultFunc(
      [],
      { local: {}, remote: {} },
      { local: {}, remote: {} },
      {
        "archived-empty": archivedEmpty,
        "archived-nonempty": archivedNonEmpty,
      },
      ["archived-empty", "archived-nonempty"]
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("archived-empty");
  });

  it("excludes hidden archived empty branches", () => {
    const archivedEmpty = createBranchEntry({
      id: "archived-empty",
      location: LoreBranchLocation.REMOTE,
    });
    archivedEmpty.latest = "fork-rev";
    archivedEmpty.stack = [{ branch: "parent", revision: "fork-rev" }];
    const result = selectEmptyBranches.resultFunc(
      [],
      { local: {}, remote: {} },
      { local: {}, remote: {} },
      { "archived-empty": archivedEmpty },
      []
    );
    expect(result).toEqual([]);
  });
});

describe("selectBranchById", () => {
  const createBranchEntry = (
    overrides: Partial<{
      id: string;
      name: string;
      displayName: string;
    }> = {}
  ) => ({
    id: "branch-1",
    name: "main",
    category: "",
    latest: "rev-1",
    stack: [],
    creator: "user-1",
    created: 1000,
    isCurrent: false,
    location: LoreBranchLocation.LOCAL,
    displayName: "main",
    archived: false,
    ...overrides,
  });

  it("returns undefined when branches array is empty", () => {
    const result = selectBranchById.resultFunc([], "branch-1");
    expect(result).toBeUndefined();
  });

  it("returns undefined when branch not found", () => {
    const branches = [createBranchEntry({ id: "b1" })];
    const result = selectBranchById.resultFunc(branches, "non-existent");
    expect(result).toBeUndefined();
  });

  it("returns branch when found", () => {
    const branches = [
      createBranchEntry({ id: "b1", name: "main" }),
      createBranchEntry({ id: "b2", name: "feature" }),
    ];
    const result = selectBranchById.resultFunc(branches, "b2");
    expect(result).toBeDefined();
    expect(result?.id).toBe("b2");
    expect(result?.name).toBe("feature");
  });

  it("returns first match when multiple branches have same id", () => {
    const branches = [
      createBranchEntry({ id: "b1", name: "first" }),
      createBranchEntry({ id: "b1", name: "second" }),
    ];
    const result = selectBranchById.resultFunc(branches, "b1");
    expect(result?.name).toBe("first");
  });
});

describe("selectCurrentBranchId", () => {
  it("returns null when no current branch", () => {
    const state = createState();
    expect(selectCurrentBranchId(state)).toBeNull();
  });

  it("returns current branch id when set", () => {
    const state = createState({
      branchesSlice: {
        list: { local: [], remote: [] },
        currentBranchId: "branch-123",
        archivedBranches: {},
        revealedArchivedBranchIds: [],
        pendingVisibleArchivedBranchIds: [],
        hiddenArchivedParents: {},
        layoutAnchorNodeId: null,
        viewedBranchId: null,
      },
    });
    expect(selectCurrentBranchId(state)).toBe("branch-123");
  });
});

describe("selectPushedRevisionsForCurrentBranch", () => {
  it("returns empty object when no current branch", () => {
    const revisions = {
      local: { b1: { "rev-1": {} as IRevisionData } },
      remote: { b1: { "rev-1": {} as IRevisionData } },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      null,
      revisions,
      null
    );
    expect(result).toEqual({});
  });

  it("returns empty object when current branch has no remote revisions", () => {
    const revisions = {
      local: { b1: { "rev-1": {} as IRevisionData } },
      remote: {},
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      null
    );
    expect(result).toEqual({});
  });

  it("returns map of pushed revisions for current branch", () => {
    const revisions = {
      local: {},
      remote: {
        b1: {
          "rev-1": {} as IRevisionData,
          "rev-2": {} as IRevisionData,
          "rev-3": {} as IRevisionData,
        },
      },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      null
    );
    expect(result).toEqual({
      "rev-1": true,
      "rev-2": true,
      "rev-3": true,
    });
  });

  it("only returns revisions for current branch", () => {
    const revisions = {
      local: {},
      remote: {
        b1: { "rev-1": {} as IRevisionData },
        b2: { "rev-2": {} as IRevisionData, "rev-3": {} as IRevisionData },
      },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      null
    );
    expect(result).toEqual({ "rev-1": true });
    expect(result["rev-2"]).toBeUndefined();
    expect(result["rev-3"]).toBeUndefined();
  });

  const rev = (parent: string) =>
    ({ parent: [parent, ""], metadata: { timestamp: 1 } }) as IRevisionData;

  it("marks revisions reachable from the remote tip as pushed even when only the local copy loaded them", () => {
    const revisions = {
      local: {
        b1: {
          "rev-3": rev("rev-2"),
          "rev-2": rev("rev-1"),
          "rev-1": rev("fork"),
        },
      },
      remote: { b1: { "rev-3": rev("rev-2") } },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      "rev-3"
    );
    expect(result).toEqual({ "rev-3": true, "rev-2": true, "rev-1": true });
  });

  it("leaves local revisions above the remote tip unpushed", () => {
    const revisions = {
      local: {
        b1: {
          "rev-4": rev("rev-3"),
          "rev-3": rev("rev-2"),
          "rev-2": rev("fork"),
        },
      },
      remote: { b1: {} },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      "rev-3"
    );
    expect(result).toEqual({ "rev-3": true, "rev-2": true });
    expect(result["rev-4"]).toBeUndefined();
  });

  it("stops the chain at a revision that is not loaded and keeps the remote bucket", () => {
    const revisions = {
      local: { b1: { "rev-3": rev("rev-2") } },
      remote: { b1: { "rev-0": rev("fork") } },
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      "rev-3"
    );
    expect(result).toEqual({ "rev-3": true, "rev-0": true });
  });

  it("ignores an all-zero remote tip", () => {
    const revisions = {
      local: { b1: { "rev-1": rev("fork") } },
      remote: {},
    };
    const result = selectPushedRevisionsForCurrentBranch.resultFunc(
      "b1",
      revisions,
      "0".repeat(64)
    );
    expect(result).toEqual({});
  });

  it("returns same empty object reference when no current branch", () => {
    const revisions = { local: {}, remote: {} };
    const result1 = selectPushedRevisionsForCurrentBranch.resultFunc(
      null,
      revisions,
      null
    );
    const result2 = selectPushedRevisionsForCurrentBranch.resultFunc(
      null,
      revisions,
      null
    );
    expect(result1).toBe(result2);
  });
});
