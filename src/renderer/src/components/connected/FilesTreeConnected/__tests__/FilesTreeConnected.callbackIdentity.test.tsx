// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// FilesTree.tsx's comparator compares these callbacks, so an identity that
// churns per status read would re-render every visible row.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const captured: Array<Record<string, unknown>> = [];

vi.mock("../../../FilesTree", () => ({
  FilesTree: (props: Record<string, unknown>) => {
    captured.push(props);
    return null;
  },
}));

vi.mock("../../FilesTreeContextMenuConnected", () => ({
  FilesTreeContextMenuConnected: () => null,
}));

// A whole Redux-connected feature with its own reducer dependencies; this
// file only cares that FilesTreeConnected's own callbacks stay stable.
vi.mock("../../RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: () => null,
}));

const { FilesTreeConnected } = await import("../FilesTreeConnected");

const REPO_PATH = "/repos/identity";
const REPO_ID = "repo-identity";

const makeFile = (path: string) =>
  ({
    path,
    size: 1,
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

const makePayload = (
  statusFiles: SliceRepository["statusFiles"],
  branchName = "main"
): SliceRepository =>
  ({
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    repositoryName: "identity",
    statusRevision: {
      repository: REPO_ID,
      branch: "b1",
      branchName,
      revision: "rev-1",
      revisionNumber: 1,
      revisionLocal: "rev-1",
      revisionLocalNumber: 1,
    },
    statusFiles,
    ignoredPaths: [],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

// Same data, freshly built objects — what every watcher-driven status read looks like.
const statusRead = (
  statusFiles: SliceRepository["statusFiles"],
  branchName = "main"
) =>
  loreLoadRepository.fulfilled(makePayload(statusFiles, branchName), "req", {
    path: REPO_PATH,
  });

const files = [makeFile("src/a.ts"), makeFile("src/b.ts")];

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

describe("FilesTreeConnected callback identity", () => {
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
        <FilesTreeConnected />
      </Provider>
    );

    const rendersBefore = captured.length;

    act(() => {
      store.dispatch(statusRead(files));
    });

    expect(captured.length).toBe(rendersBefore);
  });

  it("keeps onFileClick and onDirectoryClick stable when the file list changes", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead(files));
    });
    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const first = captured[captured.length - 1];
    const rendersBefore = captured.length;

    // A real change re-renders; the callbacks must survive it, since the row
    // comparators compare them.
    act(() => {
      store.dispatch(statusRead([...files, makeFile("src/c.ts")]));
    });

    expect(captured.length).toBeGreaterThan(rendersBefore);
    const last = captured[captured.length - 1];

    expect(last.onFileClick).toBe(first.onFileClick);
    expect(last.onDirectoryClick).toBe(first.onDirectoryClick);
  });

  it("replaces onFileClick when the branch actually changes", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead(files, "main"));
    });
    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const first = captured[captured.length - 1];

    act(() => {
      store.dispatch(statusRead(files, "feature"));
    });

    expect(captured[captured.length - 1].onFileClick).not.toBe(
      first.onFileClick
    );
  });
});
