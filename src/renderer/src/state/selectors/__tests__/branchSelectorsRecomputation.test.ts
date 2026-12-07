// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { loreBranchList } from "@renderer/state/actions/loreBranchList";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
  loreBranchListBegin,
  loreBranchListEntries,
} from "@renderer/state/slices/branchesSlice";
import repositoriesReducer, {
  initialState as repositoriesInitialState,
  setRepositoryFileCount,
  setRepositoryScanState,
  toggleLocalFavorite,
} from "@renderer/state/slices/repositoriesSlice";
import usersReducer, {
  initialState as usersInitialState,
  loreUserInfoEntry,
} from "@renderer/state/slices/usersSlice";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { describe, expect, it } from "vitest";

import { branchesIsListingSelector } from "../branchesIsListingSelector";
import {
  lastLoadedRepositoryBranchListNeedsRefetchSelector,
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositoryIsListingBranchesSelector,
  noBranchEntries,
  noBranches,
} from "../lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryBaseBranchesSelector,
  lastLoadedRepositoryCombinedBranchesSelector,
} from "../lastLoadedRepositoryCombinedBranches";
import { lastLoadedRepositoryCurrentBranchHasStagedFilesSelector } from "../lastLoadedRepositoryCurrentBranchHasStagedFilesSelector";
import { lastLoadedRepositorySelectedBranchSelector } from "../lastLoadedRepositorySelectedBranchSelector";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { RootState } from "@renderer/state/store";

const REPO_PATH = "/repos/branches-perf";
const REPO_KEY = hashRepositoryPath(REPO_PATH);
const REPO_ID = "repo-branches-perf";
const BRANCH_COUNT = 300;

type Repositories = ReturnType<typeof repositoriesReducer>;
type Branches = ReturnType<typeof branchesReducer>;
type Users = ReturnType<typeof usersReducer>;

interface Slices {
  repositories: Repositories;
  branches: Branches;
  users: Users;
}

const buildState = ({ repositories, branches, users }: Slices): RootState =>
  ({
    repositories,
    branches,
    users,
    global: {
      branchFilter: { local: true, remote: true, archived: false },
    },
  }) as unknown as RootState;

const makeStatusFile = (
  path: string,
  flagStaged = 0
): SliceRepository["statusFiles"][number] =>
  ({
    path,
    size: path.length,
    action: 2,
    type: 1,
    flagStaged,
    flagMerged: 0,
    flagConflict: 0,
    flagConflictUnresolved: 0,
    flagConflictAutomerged: 0,
    flagConflictMine: 0,
    flagConflictTheirs: 0,
    flagDirty: 1,
    fromPath: "",
  }) as unknown as SliceRepository["statusFiles"][number];

const readStatus = (
  repositories: Repositories,
  statusFiles: SliceRepository["statusFiles"],
  branch = { id: "id-0", name: "main" }
): Repositories =>
  repositoriesReducer(
    repositories,
    loreLoadRepository.fulfilled(
      {
        id: REPO_ID,
        repositoryPath: REPO_PATH,
        repositoryName: "branches-perf",
        statusRevision: {
          repository: REPO_ID,
          branch: branch.id,
          branchName: branch.name,
          revision: "rev-1",
          revisionNumber: 1,
          revisionLocal: "rev-1",
          revisionLocalNumber: 1,
        },
        statusFiles,
        ignoredPaths: [],
        orgName: null,
        serverUrl: null,
      } as unknown as SliceRepository,
      "req",
      { path: REPO_PATH }
    )
  );

// Status reads also feed the branches slice (selectedBranchId), as in the store.
const applyStatusRead = (
  slices: Slices,
  statusFiles: SliceRepository["statusFiles"],
  branch = { id: "id-0", name: "main" }
): Slices => {
  const repositories = readStatus(slices.repositories, statusFiles, branch);
  const action = loreLoadRepository.fulfilled(
    repositories.list[REPO_KEY]!,
    "req",
    { path: REPO_PATH }
  );
  return {
    ...slices,
    repositories,
    branches: branchesReducer(slices.branches, action),
  };
};

const makeBranch = (i: number, location: LoreBranchLocation) =>
  ({
    id: `id-${i}`,
    name: i === 0 ? "main" : `branch-${i}`,
    location,
    isCurrent: i === 0,
    category: "",
    latest: `latest-${i}`,
    creator: `user-${i % 5}`,
    created: i,
    deleted: false,
    stack: [],
  }) as unknown as LoreBranchListEntryEventData;

const entriesAction = (events: LoreBranchListEntryEventData[]) =>
  loreBranchListEntries({
    commandId: "cmd-seed",
    events: events.map((data) => ({ data })),
    metadata: { repositoryId: REPO_ID },
  } as unknown as Parameters<typeof loreBranchListEntries>[0]);

const userInfoAction = (repositoryId: string, id: string, name: string) =>
  loreUserInfoEntry({
    event: { data: { id, name } },
    metadata: { repositoryId },
  } as unknown as Parameters<typeof loreUserInfoEntry>[0]);

const statusFiles = [makeStatusFile("src/a.ts"), makeStatusFile("src/b.ts")];

const seed = (): Slices => {
  let slices: Slices = {
    repositories: repositoriesInitialState,
    branches: branchesInitialState,
    users: usersInitialState,
  };
  slices = applyStatusRead(slices, statusFiles);

  const local = Array.from({ length: BRANCH_COUNT }, (_, i) =>
    makeBranch(i, LoreBranchLocation.LOCAL)
  );
  const remote = Array.from({ length: BRANCH_COUNT / 2 }, (_, i) =>
    makeBranch(i, LoreBranchLocation.REMOTE)
  );
  let branches = branchesReducer(slices.branches, entriesAction(local));
  branches = branchesReducer(branches, entriesAction(remote));
  branches = branchesReducer(
    branches,
    loreBranchList.fulfilled(undefined, "req-seed", {
      path: REPO_PATH,
      repositoryId: REPO_ID,
    })
  );
  const users = usersReducer(
    slices.users,
    userInfoAction(REPO_ID, "user-0", "Zed")
  );
  return { ...slices, branches, users };
};

const selectors = {
  combined: (s: RootState) => lastLoadedRepositoryCombinedBranchesSelector(s),
  base: (s: RootState) => lastLoadedRepositoryBaseBranchesSelector(s),
  branches: (s: RootState) => lastLoadedRepositoryBranchesSelector(s),
  branchesSorted: (s: RootState) =>
    lastLoadedRepositoryBranchesSelector(s, true, true),
  selected: (s: RootState) => lastLoadedRepositorySelectedBranchSelector(s),
  isListing: (s: RootState) => lastLoadedRepositoryIsListingBranchesSelector(s),
  incomplete: (s: RootState) =>
    lastLoadedRepositoryBranchListNeedsRefetchSelector(s),
  pageIsListing: (s: RootState) => branchesIsListingSelector(s),
};

const memoized = [
  lastLoadedRepositoryCombinedBranchesSelector,
  lastLoadedRepositoryBaseBranchesSelector,
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositorySelectedBranchSelector,
  lastLoadedRepositoryIsListingBranchesSelector,
  lastLoadedRepositoryBranchListNeedsRefetchSelector,
];

const readAll = (state: RootState) => ({
  combined: selectors.combined(state),
  base: selectors.base(state),
  branches: selectors.branches(state),
  branchesSorted: selectors.branchesSorted(state),
  selected: selectors.selected(state),
  isListing: selectors.isListing(state),
  incomplete: selectors.incomplete(state),
  pageIsListing: selectors.pageIsListing(state),
});

const recomputations = () => memoized.map((s) => s.recomputations());

const expectUnchanged = (
  before: Slices,
  after: Slices,
  pick: (keyof typeof selectors)[] = Object.keys(
    selectors
  ) as (keyof typeof selectors)[]
) => {
  const first = readAll(buildState(before));
  const counts = recomputations();
  const second = readAll(buildState(after));

  for (const key of pick) {
    expect(second[key], key).toBe(first[key]);
  }
  if (pick.length === Object.keys(selectors).length) {
    expect(recomputations()).toEqual(counts);
  }
};

describe("branch selector recomputation", () => {
  it("seeds a large branch list", () => {
    const { combined, base, branches, selected } = readAll(buildState(seed()));
    expect(combined).toHaveLength(BRANCH_COUNT);
    expect(base).toHaveLength(BRANCH_COUNT);
    expect(branches.local).toHaveLength(BRANCH_COUNT);
    expect(selected?.name).toBe("main");
  });

  it("holds on a status read that only adds a status file", () => {
    const before = seed();
    const after = applyStatusRead(before, [
      ...statusFiles,
      makeStatusFile("src/c.ts"),
    ]);
    expect(after.repositories).not.toBe(before.repositories);
    expectUnchanged(before, after);
  });

  it("holds across a setRepositoryScanState cycle", () => {
    const before = seed();
    let repositories = repositoriesReducer(
      before.repositories,
      setRepositoryScanState({
        repositoryPath: REPO_PATH,
        scanState: "scanning",
      })
    );
    const mid = { ...before, repositories };
    expectUnchanged(before, mid);
    repositories = repositoriesReducer(
      repositories,
      setRepositoryScanState({
        repositoryPath: REPO_PATH,
        scanState: "scanned",
      })
    );
    expectUnchanged(mid, { ...before, repositories });
  });

  it("holds on setRepositoryFileCount", () => {
    const before = seed();
    const repositories = repositoriesReducer(
      before.repositories,
      setRepositoryFileCount({ repositoryPath: REPO_PATH, fileCount: 12345 })
    );
    expectUnchanged(before, { ...before, repositories });
  });

  it("holds on toggleLocalFavorite", () => {
    const before = seed();
    const repositories = repositoriesReducer(
      before.repositories,
      toggleLocalFavorite(REPO_KEY)
    );
    expectUnchanged(before, { ...before, repositories });
  });

  it("holds for non-waiting callers on branch-list pending plus an empty BEGIN", () => {
    const before = seed();
    let branches = branchesReducer(
      before.branches,
      loreBranchList.pending("req-refresh", {
        path: REPO_PATH,
        repositoryId: REPO_ID,
      })
    );
    branches = branchesReducer(
      branches,
      loreBranchListBegin({
        commandId: "req-refresh",
        event: { data: { location: LoreBranchLocation.LOCAL } },
        metadata: { repositoryId: REPO_ID },
      } as unknown as Parameters<typeof loreBranchListBegin>[0])
    );
    expect(branches.list[REPO_ID]?.isListingBranches).toBe(true);
    expectUnchanged(before, { ...before, branches }, [
      "combined",
      "base",
      "branches",
      "selected",
    ]);
  });

  it("holds on loreUserInfoEntry for another repository", () => {
    const before = seed();
    const users = usersReducer(
      before.users,
      userInfoAction("other-repo", "user-1", "Alice")
    );
    expectUnchanged(before, { ...before, users });
  });

  it("recomputes exactly once and includes a genuinely new branch", () => {
    const before = seed();
    readAll(buildState(before));
    const combinedBefore =
      lastLoadedRepositoryCombinedBranchesSelector.recomputations();
    const baseBefore =
      lastLoadedRepositoryBaseBranchesSelector.recomputations();

    const branches = branchesReducer(
      before.branches,
      entriesAction([makeBranch(BRANCH_COUNT, LoreBranchLocation.LOCAL)])
    );
    const after = buildState({ ...before, branches });
    const combined = lastLoadedRepositoryCombinedBranchesSelector(after);
    const base = lastLoadedRepositoryBaseBranchesSelector(after);

    expect(lastLoadedRepositoryCombinedBranchesSelector.recomputations()).toBe(
      combinedBefore + 1
    );
    expect(lastLoadedRepositoryBaseBranchesSelector.recomputations()).toBe(
      baseBefore + 1
    );
    expect(combined.some((b) => b.id === `id-${BRANCH_COUNT}`)).toBe(true);
    expect(base.some((b) => b.id === `id-${BRANCH_COUNT}`)).toBe(true);
  });

  it("re-sorts when the current branch changes", () => {
    const before = seed();
    expect(selectors.combined(buildState(before))[1]?.name).not.toBe(
      "branch-150"
    );

    const after = applyStatusRead(before, statusFiles, {
      id: "id-150",
      name: "branch-150",
    });
    const state = buildState(after);

    expect(selectors.selected(state)?.name).toBe("branch-150");
    expect(selectors.combined(state)[0]?.name).toBe("main");
    expect(selectors.combined(state)[1]?.name).toBe("branch-150");
    expect(selectors.base(state)[1]?.name).toBe("branch-150");
    expect(selectors.branchesSorted(state).local[1]?.name).toBe("branch-150");
  });

  it("fills creator-username when this repository's user resolves", () => {
    const before = seed();
    const first = selectors.combined(buildState(before));
    expect(
      first.find((b) => b.id === "id-1")?.["creator-username"]
    ).toBeUndefined();
    const count = lastLoadedRepositoryCombinedBranchesSelector.recomputations();

    const users = usersReducer(
      before.users,
      userInfoAction(REPO_ID, "user-1", "Alice")
    );
    const second = selectors.combined(buildState({ ...before, users }));

    expect(lastLoadedRepositoryCombinedBranchesSelector.recomputations()).toBe(
      count + 1
    );
    expect(second).not.toBe(first);
    expect(second.find((b) => b.id === "id-1")?.["creator-username"]).toBe(
      "Alice"
    );
  });
});

describe("selected branch fallback", () => {
  const seedWithoutBranches = (): Slices =>
    applyStatusRead(
      {
        repositories: repositoriesInitialState,
        branches: branchesInitialState,
        users: usersInitialState,
      },
      statusFiles,
      { id: "id-dev", name: "dev" }
    );

  it("returns the same object across status reads", () => {
    const before = seedWithoutBranches();
    const first = selectors.selected(buildState(before));
    expect(first).toEqual({ name: "dev" });

    const after = applyStatusRead(
      before,
      [...statusFiles, makeStatusFile("src/c.ts")],
      { id: "id-dev", name: "dev" }
    );
    expect(selectors.selected(buildState(after))).toBe(first);
  });

  it("returns a new object with the new name when branchName changes", () => {
    const before = seedWithoutBranches();
    const first = selectors.selected(buildState(before));

    const after = applyStatusRead(before, statusFiles, {
      id: "id-feature",
      name: "feature",
    });
    const second = selectors.selected(buildState(after));

    expect(second).not.toBe(first);
    expect(second).toEqual({ name: "feature" });
  });
});

describe("current branch has staged files", () => {
  const selector = lastLoadedRepositoryCurrentBranchHasStagedFilesSelector;

  it("does not recompute on a scan state flip", () => {
    const before = seed();
    expect(selector(buildState(before))).toBe(false);
    const count = selector.recomputations();

    const repositories = repositoriesReducer(
      before.repositories,
      setRepositoryScanState({
        repositoryPath: REPO_PATH,
        scanState: "scanning",
      })
    );
    selector(buildState({ ...before, repositories }));

    expect(selector.recomputations()).toBe(count);
  });

  it("recomputes and flips when a file becomes staged", () => {
    const before = seed();
    expect(selector(buildState(before))).toBe(false);
    const count = selector.recomputations();

    const after = applyStatusRead(before, [
      makeStatusFile("src/a.ts", 1),
      makeStatusFile("src/b.ts"),
    ]);

    expect(selector(buildState(after))).toBe(true);
    expect(selector.recomputations()).toBe(count + 1);
  });
});

describe("waiting path (waitForAllEntries = true)", () => {
  it("returns stable empty result while branch list is in progress", () => {
    const before = seed();
    const beforeState = buildState(before);

    // Get the previously loaded branches (non-waiting call)
    const previouslyLoaded = lastLoadedRepositoryBranchesSelector(beforeState);
    expect(previouslyLoaded.local.length).toBeGreaterThan(0);

    // Trigger a branch list refresh
    let branches = branchesReducer(
      before.branches,
      loreBranchList.pending("req-refresh", {
        path: REPO_PATH,
        repositoryId: REPO_ID,
      })
    );
    branches = branchesReducer(
      branches,
      loreBranchListBegin({
        commandId: "req-refresh",
        event: { data: { location: LoreBranchLocation.LOCAL } },
        metadata: { repositoryId: REPO_ID },
      } as unknown as Parameters<typeof loreBranchListBegin>[0])
    );

    const inProgressState = buildState({ ...before, branches });

    // Waiting call should return noBranches
    const waitingResult = lastLoadedRepositoryBranchesSelector(
      inProgressState,
      true
    );
    expect(waitingResult).toBe(noBranches);

    // Base and combined selectors should also return empty for waiting callers
    const baseResult = lastLoadedRepositoryBaseBranchesSelector(
      inProgressState,
      true
    );
    expect(baseResult).toBe(noBranchEntries);

    const combinedResult = lastLoadedRepositoryCombinedBranchesSelector(
      inProgressState,
      true
    );
    expect(combinedResult).toBe(noBranchEntries);
  });

  it("returns real branches after the list completes", () => {
    const before = seed();

    // Trigger a branch list refresh with entries and completion
    let branches = branchesReducer(
      before.branches,
      loreBranchList.pending("req-refresh", {
        path: REPO_PATH,
        repositoryId: REPO_ID,
      })
    );
    branches = branchesReducer(
      branches,
      loreBranchListBegin({
        commandId: "req-refresh",
        event: { data: { location: LoreBranchLocation.LOCAL } },
        metadata: { repositoryId: REPO_ID },
      } as unknown as Parameters<typeof loreBranchListBegin>[0])
    );

    // Add a new branch entry
    const newBranch = makeBranch(999, LoreBranchLocation.LOCAL);
    branches = branchesReducer(branches, entriesAction([newBranch]));

    // Complete the list
    branches = branchesReducer(
      branches,
      loreBranchList.fulfilled(undefined, "req-refresh", {
        path: REPO_PATH,
        repositoryId: REPO_ID,
      })
    );

    const afterState = buildState({ ...before, branches });

    // Waiting call should now return real branches
    const waitingResult = lastLoadedRepositoryBranchesSelector(
      afterState,
      true
    );
    expect(waitingResult).not.toBe(noBranches);
    expect(waitingResult.local.length).toBeGreaterThan(0);

    // Base selector should also return real branches
    const baseResult = lastLoadedRepositoryBaseBranchesSelector(
      afterState,
      true
    );
    expect(baseResult).not.toBe(noBranchEntries);
    expect(baseResult.length).toBeGreaterThan(0);

    // Combined selector should also return real branches
    const combinedResult = lastLoadedRepositoryCombinedBranchesSelector(
      afterState,
      true
    );
    expect(combinedResult).not.toBe(noBranchEntries);
    expect(combinedResult.length).toBeGreaterThan(0);
  });

  it("keeps non-waiting caller caches separate from waiting path", () => {
    const before = seed();
    const beforeState = buildState(before);

    // Get the previously loaded branches (non-waiting call)
    const previouslyLoadedNonWaiting =
      lastLoadedRepositoryBranchesSelector(beforeState);
    expect(previouslyLoadedNonWaiting.local.length).toBeGreaterThan(0);

    // Trigger a branch list refresh
    let branches = branchesReducer(
      before.branches,
      loreBranchList.pending("req-refresh", {
        path: REPO_PATH,
        repositoryId: REPO_ID,
      })
    );
    branches = branchesReducer(
      branches,
      loreBranchListBegin({
        commandId: "req-refresh",
        event: { data: { location: LoreBranchLocation.LOCAL } },
        metadata: { repositoryId: REPO_ID },
      } as unknown as Parameters<typeof loreBranchListBegin>[0])
    );

    const inProgressState = buildState({ ...before, branches });

    // Waiting call returns empty
    const waitingResult = lastLoadedRepositoryBranchesSelector(
      inProgressState,
      true
    );
    expect(waitingResult).toBe(noBranches);

    // Non-waiting call still returns the previously loaded branches
    const nonWaitingResult =
      lastLoadedRepositoryBranchesSelector(inProgressState);
    expect(nonWaitingResult).toBe(previouslyLoadedNonWaiting);
    expect(nonWaitingResult.local.length).toBeGreaterThan(0);
  });
});
