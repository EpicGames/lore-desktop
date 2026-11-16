// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import repositoriesReducer, {
  initialState as repositoriesInitialState,
} from "@renderer/state/slices/repositoriesSlice";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import { lastLoadedRepositoryFileTreeSelector } from "../lastLoadedRepositoryFileTreeSelector";
import { selectLastLoadedRepositoryStatusFileIndexes } from "../lastLoadedRepositoryStatusFileIndexesSelector";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { RootState } from "@renderer/state/store";

const REPO_PATH = "/repos/perf";
const REPO_KEY = hashRepositoryPath(REPO_PATH);
const REVISION = "rev-local-1";

const makeStatusFile = (path: string): SliceRepository["statusFiles"][number] =>
  ({
    path,
    size: path.length * 7,
    action: 2,
    type: 1,
    flagStaged: 0,
    flagMerged: 0,
    flagConflict: 0,
    flagConflictUnresolved: 0,
    flagConflictAutomerged: 0,
    flagConflictMine: 0,
    flagConflictTheirs: 0,
    flagDirty: 1,
    fromPath: "",
  }) as unknown as SliceRepository["statusFiles"][number];

const paths = Array.from(
  { length: 200 },
  (_, i) => `src/module-${i % 12}/file-${i}.ts`
);

// Fresh objects every call — a status read never returns the previous arrays.
const makePayload = (filePaths: string[]): SliceRepository =>
  ({
    id: "repo-perf",
    repositoryPath: REPO_PATH,
    repositoryName: "perf",
    statusRevision: {
      repository: "repo-perf",
      branch: "branch-1",
      branchName: "main",
      revision: REVISION,
      revisionNumber: 9,
      revisionLocal: REVISION,
      revisionLocalNumber: 9,
    },
    statusFiles: filePaths.map(makeStatusFile),
    ignoredPaths: ["node_modules", "out"],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

// Built once and shared by reference: these slices are unrelated inputs to the
// file-tree selector, so rebuilding them per call would invalidate its memo and
// mask what this test measures.
const filesTreeState = {
  list: {
    [REVISION]: paths.map((p) => ({
      name: p.split("/").pop() ?? p,
      relativePath: p,
      fullPath: `${REPO_PATH}/${p}`,
      type: "file",
      isFetched: true,
    })),
  },
  files: {},
  filters: { onlyModifiedFiles: false },
  isLoadingStagedFolders: false,
  trackedChildren: {},
};
const submitFlowState = { conflictResolutions: {}, optimisticStaging: {} };

const buildState = (
  repositories: ReturnType<typeof repositoriesReducer>
): RootState =>
  ({
    repositories,
    filesTree: filesTreeState,
    submitFlow: submitFlowState,
  }) as unknown as RootState;

const readStatus = (
  repositories: ReturnType<typeof repositoriesReducer>,
  filePaths: string[]
) =>
  repositoriesReducer(
    repositories,
    loreLoadRepository.fulfilled(makePayload(filePaths), "req", {
      path: REPO_PATH,
    })
  );

describe("file tree recomputation", () => {
  it("does not rebuild the tree when a status read returns the same 200 files", () => {
    let repositories = readStatus(repositoriesInitialState, paths);
    const tree = lastLoadedRepositoryFileTreeSelector(buildState(repositories));
    expect(tree.length).toBeGreaterThan(0);

    const before = lastLoadedRepositoryFileTreeSelector.recomputations();

    // Ten more reads of an unchanged repo, each with freshly built payloads and
    // a different SDK walk order (the SDK's order is not stable).
    for (let i = 0; i < 10; i++) {
      const shuffled = [...paths].reverse();
      repositories = readStatus(repositories, i % 2 ? shuffled : paths);
      lastLoadedRepositoryFileTreeSelector(buildState(repositories));
    }

    expect(lastLoadedRepositoryFileTreeSelector.recomputations()).toBe(before);
  });

  // The changes / conflicts trees call the same selector with
  // forceOnlyModified: true, so that variant needs its own memo to hold too.
  it("does not rebuild the forceOnlyModified variant on a no-op read", () => {
    let repositories = readStatus(repositoriesInitialState, paths);
    lastLoadedRepositoryFileTreeSelector(buildState(repositories), true);
    const before = lastLoadedRepositoryFileTreeSelector.recomputations();

    for (let i = 0; i < 5; i++) {
      repositories = readStatus(repositories, paths);
      lastLoadedRepositoryFileTreeSelector(buildState(repositories), true);
    }

    expect(lastLoadedRepositoryFileTreeSelector.recomputations()).toBe(before);
  });

  it("does not recompute the status file indexes on a no-op read", () => {
    let repositories = readStatus(repositoriesInitialState, paths);
    selectLastLoadedRepositoryStatusFileIndexes(buildState(repositories));
    const before = selectLastLoadedRepositoryStatusFileIndexes.recomputations();

    for (let i = 0; i < 5; i++) {
      repositories = readStatus(repositories, paths);
      selectLastLoadedRepositoryStatusFileIndexes(buildState(repositories));
    }

    expect(selectLastLoadedRepositoryStatusFileIndexes.recomputations()).toBe(
      before
    );
  });

  it("rebuilds the tree exactly once when a file is genuinely added", () => {
    let repositories = readStatus(repositoriesInitialState, paths);
    lastLoadedRepositoryFileTreeSelector(buildState(repositories));
    const before = lastLoadedRepositoryFileTreeSelector.recomputations();

    repositories = readStatus(repositories, [...paths, "src/module-0/new.ts"]);
    const tree = lastLoadedRepositoryFileTreeSelector(buildState(repositories));

    expect(lastLoadedRepositoryFileTreeSelector.recomputations()).toBe(
      before + 1
    );
    expect(
      repositories.list[REPO_KEY]?.statusFiles.some(
        (f) => f.path === "src/module-0/new.ts"
      )
    ).toBe(true);
    expect(tree.length).toBeGreaterThan(0);
  });
});
