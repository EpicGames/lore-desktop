// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { AUTO_EXPAND_MAX_FILES } from "../../../FilesTree/constants";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const listing = vi.hoisted(() => ({ release: () => {} }));

vi.mock("@renderer/state/actions/filesTreeListStagedDirectories", async () => {
  const { createAsyncThunk } = await import("@reduxjs/toolkit");
  return {
    filesTreeListStagedDirectories: createAsyncThunk(
      "filesTree/listStagedDirectories",
      () =>
        new Promise((resolve) => {
          listing.release = () =>
            resolve({ failedPaths: [], stillMissing: [] });
        })
    ),
  };
});
vi.mock("@renderer/components/FilesTreeSkeleton", () => ({
  FilesTreeSkeleton: () => <div data-testid="skeleton" />,
}));
vi.mock("../../ConflictsFlowFilesTreeConnected", () => ({
  ConflictsFlowFilesTreeConnected: () => <div data-testid="tree" />,
}));
vi.mock("../../ConflictsFlowButtonConnected", () => ({
  ConflictsFlowButtonConnected: () => null,
}));
vi.mock("../../ConflictsFlowStatusConnected", () => ({
  ConflictsFlowStatusConnected: () => null,
}));
vi.mock("../../ConflictsHeaderContextMenuConnected", () => ({
  ConflictsHeaderContextMenuConnected: () => null,
}));
vi.mock("@renderer/components/connected/BackToFileBrowserConnected", () => ({
  BackToFileBrowserConnected: () => null,
}));

const { ConflictsFlowSidebarConnected } =
  await import("../ConflictsFlowSidebarConnected");

const REPO_PATH = "/repos/conflicts-skeleton";
const REPO_ID = "repo-conflicts-skeleton";

const makeConflictFile = (path: string) =>
  ({
    path,
    size: 1,
    action: 2,
    type: 1,
    flagStaged: 1,
    flagMerged: 0,
    flagConflict: 1,
    flagConflictUnresolved: 1,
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
      repositoryName: "conflicts-skeleton",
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

const renderSidebar = (conflictCount: number) => {
  const store = configureStore({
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
  store.dispatch(
    statusRead(
      Array.from({ length: conflictCount }, (_, i) =>
        makeConflictFile(`dir${i % 10}/f${i}.ts`)
      )
    )
  );
  render(
    <Provider store={store}>
      <ConflictsFlowSidebarConnected />
    </Provider>
  );
};

describe("ConflictsFlowSidebarConnected folder listing skeleton", () => {
  it("shows the skeleton above the limit until the folder listing settles", async () => {
    renderSidebar(AUTO_EXPAND_MAX_FILES + 1);
    expect(screen.queryByTestId("tree")).toBeNull();
    expect(screen.getByTestId("skeleton")).toBeTruthy();

    await act(async () => {
      listing.release();
    });

    expect(screen.getByTestId("tree")).toBeTruthy();
    expect(screen.queryByTestId("skeleton")).toBeNull();
  });

  it("shows the tree at the limit before the listing settles", () => {
    renderSidebar(AUTO_EXPAND_MAX_FILES);
    expect(screen.getByTestId("tree")).toBeTruthy();
  });
});
