// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider, useSelector } from "react-redux";
import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryFileTreeSelector } from "../selectors/lastLoadedRepositoryFileTreeSelector";
import { lastLoadedRepositoryHasConflictsSelector } from "../selectors/lastLoadedRepositoryHasConflictsSelector";
import { lastLoadedRepositoryStagingCountSelector } from "../selectors/lastLoadedRepositoryStagingCountSelector";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { RootState } from "@renderer/state/store";

const REPO_PATH = "/repos/render";
const REVISION = "rev-1";

const makeFile = (
  path: string,
  overrides: Record<string, unknown> = {}
): SliceRepository["statusFiles"][number] =>
  ({
    path,
    size: 100,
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
    ...overrides,
  }) as unknown as SliceRepository["statusFiles"][number];

const filePaths = Array.from(
  { length: 60 },
  (_, i) => `src/dir-${i % 6}/f${i}.ts`
);

const makePayload = (
  statusFiles: SliceRepository["statusFiles"]
): SliceRepository =>
  ({
    id: "repo-render",
    repositoryPath: REPO_PATH,
    repositoryName: "render",
    statusRevision: {
      repository: "repo-render",
      branch: "b1",
      branchName: "main",
      revision: REVISION,
      revisionNumber: 3,
      revisionLocal: REVISION,
      revisionLocalNumber: 3,
    },
    statusFiles,
    ignoredPaths: ["node_modules"],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

// Byte-identical to the previous read: same data, freshly built objects.
const statusRead = (statusFiles: SliceRepository["statusFiles"]) =>
  loreLoadRepository.fulfilled(makePayload(statusFiles), "req", {
    path: REPO_PATH,
  });

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

describe("renders caused by a status read", () => {
  const setup = () => {
    const store = makeStore();
    const counts = { tree: 0, staging: 0, conflicts: 0 };

    const Tree = () => {
      useSelector((s: RootState) => lastLoadedRepositoryFileTreeSelector(s));
      counts.tree += 1;
      return null;
    };
    const Staging = () => {
      useSelector(lastLoadedRepositoryStagingCountSelector);
      counts.staging += 1;
      return null;
    };
    const Conflicts = () => {
      useSelector(lastLoadedRepositoryHasConflictsSelector);
      counts.conflicts += 1;
      return null;
    };

    act(() => {
      store.dispatch(statusRead(filePaths.map((p) => makeFile(p))));
    });
    render(
      <Provider store={store}>
        <Tree />
        <Staging />
        <Conflicts />
      </Provider>
    );
    return { store, counts };
  };

  it("re-renders nothing when the payload is byte-identical to the previous read", () => {
    const { store, counts } = setup();
    const before = { ...counts };

    for (let i = 0; i < 5; i++) {
      act(() => {
        store.dispatch(statusRead(filePaths.map((p) => makeFile(p))));
      });
    }

    expect(counts).toEqual(before);
  });

  it("updates the files tree, staging count and conflict banner on a real change", () => {
    const { store, counts } = setup();
    const before = { ...counts };

    act(() => {
      store.dispatch(
        statusRead([
          ...filePaths.map((p) => makeFile(p)),
          makeFile("src/dir-0/conflicted.ts", {
            flagStaged: 1,
            flagConflict: 1,
            flagConflictUnresolved: 1,
          }),
        ])
      );
    });

    expect(counts.tree).toBeGreaterThan(before.tree);
    expect(counts.staging).toBeGreaterThan(before.staging);
    expect(counts.conflicts).toBeGreaterThan(before.conflicts);

    const state = store.getState() as unknown as RootState;
    expect(lastLoadedRepositoryStagingCountSelector(state).staged).toBe(1);
    expect(lastLoadedRepositoryHasConflictsSelector(state)).toBe(true);
    expect(lastLoadedRepositoryFileTreeSelector(state).length).toBeGreaterThan(
      0
    );
  });
});
