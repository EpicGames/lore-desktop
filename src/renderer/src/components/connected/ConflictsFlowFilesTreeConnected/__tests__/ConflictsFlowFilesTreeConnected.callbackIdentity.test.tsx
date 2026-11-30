// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// FilesTreeNode's comparator compares onFileMultiSelect, so an identity that
// churns per status read would re-render every conflicts row.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AUTO_EXPAND_MAX_FILES } from "../../../FilesTree/constants";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const captured: Array<Record<string, unknown>> = [];

vi.mock("../../../FilesTree", () => ({
  FilesTree: (props: Record<string, unknown>) => {
    captured.push(props);
    return null;
  },
}));

const { ConflictsFlowFilesTreeConnected } =
  await import("../ConflictsFlowFilesTreeConnected");

const REPO_PATH = "/repos/conflicts-identity";
const REPO_ID = "repo-conflicts-identity";

const makeConflictFile = (path: string, flagConflictUnresolved = 1) =>
  ({
    path,
    size: 1,
    action: 2,
    type: 1,
    flagStaged: 1,
    flagMerged: 0,
    flagConflict: 1,
    flagConflictUnresolved,
    flagConflictAutomerged: 0,
    flagConflictMine: 0,
    flagConflictTheirs: 0,
    flagDirty: 1,
    fromPath: "",
  }) as unknown as SliceRepository["statusFiles"][number];

const statusRead = (statusFiles: SliceRepository["statusFiles"]) =>
  loreLoadRepository.fulfilled(
    {
      id: REPO_ID,
      repositoryPath: REPO_PATH,
      repositoryName: "conflicts-identity",
      statusRevision: {
        repository: REPO_ID,
        branch: "b1",
        branchName: "main",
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
  );

const files = [makeConflictFile("src/a.ts"), makeConflictFile("src/dir/b.ts")];

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      revisions: revisionsReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

const noop = () => {};
const EMPTY_SELECTION: ReadonlySet<string> = new Set();

describe("ConflictsFlowFilesTreeConnected callback identity", () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it("does not re-render at all on a byte-identical status read", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead(files));
    });
    render(
      <Provider store={store}>
        <ConflictsFlowFilesTreeConnected
          selectedFilePaths={EMPTY_SELECTION}
          onSelectionChange={noop}
        />
      </Provider>
    );

    const rendersBefore = captured.length;

    act(() => {
      store.dispatch(statusRead(files));
    });

    expect(captured.length).toBe(rendersBefore);
  });

  it("keeps the row callbacks stable when the conflict list changes", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead(files));
    });
    render(
      <Provider store={store}>
        <ConflictsFlowFilesTreeConnected
          selectedFilePaths={EMPTY_SELECTION}
          onSelectionChange={noop}
        />
      </Provider>
    );

    const first = captured[captured.length - 1];
    const rendersBefore = captured.length;

    act(() => {
      store.dispatch(statusRead([...files, makeConflictFile("src/c.ts")]));
    });

    expect(captured.length).toBeGreaterThan(rendersBefore);
    const last = captured[captured.length - 1];

    expect(last.onFileClick).toBe(first.onFileClick);
    expect(last.onDirectoryClick).toBe(first.onDirectoryClick);
    expect(last.onFileMultiSelect).toBe(first.onFileMultiSelect);
  });
});

describe("ConflictsFlowFilesTreeConnected auto-expand", () => {
  beforeEach(() => {
    captured.length = 0;
  });

  const renderWith = (statusFiles: SliceRepository["statusFiles"]) => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead(statusFiles));
    });
    render(
      <Provider store={store}>
        <ConflictsFlowFilesTreeConnected
          selectedFilePaths={EMPTY_SELECTION}
          onSelectionChange={noop}
        />
      </Provider>
    );
    return captured[captured.length - 1];
  };

  it("opens expanded at the file limit", () => {
    const atLimit = Array.from({ length: AUTO_EXPAND_MAX_FILES }, (_, i) =>
      makeConflictFile(`src/f${i}.ts`)
    );
    expect(renderWith(atLimit).expandedByDefault).toBe(true);
  });

  it("opens collapsed above the file limit", () => {
    const overLimit = Array.from(
      { length: AUTO_EXPAND_MAX_FILES + 1 },
      (_, i) => makeConflictFile(`src/f${i}.ts`, i % 2)
    );
    expect(renderWith(overLimit).expandedByDefault).toBe(false);
  });
});
