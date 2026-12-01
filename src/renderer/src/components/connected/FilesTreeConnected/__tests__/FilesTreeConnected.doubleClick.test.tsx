// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { FsNode } from "@shared/fs";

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

vi.mock("../../RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: (props: { isOpen: boolean }) => {
    modalProps.isOpen = props.isOpen;
    return null;
  },
}));

const addRepositoryViewPathMock = vi.fn();
const unwrapMock = vi.fn();

vi.mock("@renderer/state/actions/addRepositoryViewPath", () => ({
  addRepositoryViewPath: (args: unknown) => () => {
    addRepositoryViewPathMock(args);
    const promise = Promise.resolve({
      type: "fulfilled",
    }) as Promise<unknown> & {
      unwrap: () => Promise<{ unrepresentable: boolean }>;
    };
    promise.unwrap = unwrapMock;
    return promise;
  },
}));

const modalProps: { isOpen?: boolean } = {};

const openItemMock = vi.fn();
vi.mock("@renderer/state/actions/filesTreeOpenItem", () => ({
  filesTreeOpenItem: (args: unknown) => () => {
    openItemMock(args);
    return Promise.resolve();
  },
}));

const { FilesTreeConnected } = await import("../FilesTreeConnected");

const REPO_PATH = "/repos/double-click";
const REPO_ID = "repo-double-click";

const makePayload = (): SliceRepository =>
  ({
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    repositoryName: "double-click",
    statusRevision: {
      repository: REPO_ID,
      branch: "b1",
      branchName: "main",
      revision: "rev-1",
      revisionNumber: 1,
      revisionLocal: "rev-1",
      revisionLocalNumber: 1,
    },
    statusFiles: [],
    ignoredPaths: [],
    outOfViewPaths: ["secret.txt"],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

const statusRead = () =>
  loreLoadRepository.fulfilled(makePayload(), "req", { path: REPO_PATH });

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

beforeEach(() => {
  captured.length = 0;
  addRepositoryViewPathMock.mockReset();
  unwrapMock.mockReset();
  unwrapMock.mockResolvedValue({ unrepresentable: false });
  delete modalProps.isOpen;
  openItemMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

const FILE_NODE: FsNode = {
  name: "a.txt",
  relativePath: "src/a.txt",
  fullPath: `${REPO_PATH}/src/a.txt`,
  type: "file",
};

const renderAndGetHandler = () => {
  const store = makeStore();
  act(() => {
    store.dispatch(statusRead());
  });
  render(
    <Provider store={store}>
      <FilesTreeConnected />
    </Provider>
  );
  return captured[captured.length - 1].onFileDoubleClick as (
    node: FsNode
  ) => void;
};

describe("FilesTreeConnected — double-click to open", () => {
  it("opens a file on disk by its repo-relative path", () => {
    renderAndGetHandler()(FILE_NODE);

    expect(openItemMock).toHaveBeenCalledExactlyOnceWith({
      relativePath: "src/a.txt",
    });
  });

  it.each([
    ["out of view", { isOutOfView: true }],
    ["tracked only", { isTrackedOnly: true }],
    ["inside a symlink", { isInsideSymlink: true }],
  ])("does nothing for a file %s", (_label, over) => {
    renderAndGetHandler()({ ...FILE_NODE, ...over });

    expect(openItemMock).not.toHaveBeenCalled();
  });
});
