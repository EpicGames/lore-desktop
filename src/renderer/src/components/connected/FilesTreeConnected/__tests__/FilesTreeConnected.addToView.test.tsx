// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer, {
  setFilesTreeFilters,
} from "@renderer/state/slices/filesTreeSlice";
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

const { FilesTreeConnected } = await import("../FilesTreeConnected");

const REPO_PATH = "/repos/add-to-view";
const REPO_ID = "repo-add-to-view";

const makePayload = (): SliceRepository =>
  ({
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    repositoryName: "add-to-view",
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

const OUT_OF_VIEW_NODE: FsNode = {
  name: "secret.txt",
  relativePath: "secret.txt",
  fullPath: `${REPO_PATH}/secret.txt`,
  type: "file",
  isOutOfView: true,
  isDirectlyOutOfView: true,
};

const OTHER_OUT_OF_VIEW_NODE: FsNode = {
  name: "other.txt",
  relativePath: "other.txt",
  fullPath: `${REPO_PATH}/other.txt`,
  type: "file",
  isOutOfView: true,
  isDirectlyOutOfView: true,
};

beforeEach(() => {
  captured.length = 0;
  addRepositoryViewPathMock.mockReset();
  unwrapMock.mockReset();
  unwrapMock.mockResolvedValue({ unrepresentable: false });
  delete modalProps.isOpen;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("FilesTreeConnected — out-of-view wiring", () => {
  it("forwards filesTree.filters.showOutOfView to FilesTree", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });

    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    expect(captured[captured.length - 1].showOutOfView).toBe(false);

    act(() => {
      store.dispatch(
        setFilesTreeFilters({ onlyModifiedFiles: false, showOutOfView: true })
      );
    });

    expect(captured[captured.length - 1].showOutOfView).toBe(true);
  });

  it("dispatches addRepositoryViewPath with the node's path on Add to view", async () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });

    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const onAddToView = captured[captured.length - 1].onAddToView as (
      node: FsNode
    ) => Promise<void>;

    await act(async () => {
      await onAddToView(OUT_OF_VIEW_NODE);
    });

    expect(addRepositoryViewPathMock).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      path: "secret.txt",
    });
  });

  it("opens the switch dialog when the result is unrepresentable", async () => {
    unwrapMock.mockResolvedValueOnce({ unrepresentable: true });
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });

    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const onAddToView = captured[captured.length - 1].onAddToView as (
      node: FsNode
    ) => Promise<void>;

    await act(async () => {
      await onAddToView(OUT_OF_VIEW_NODE);
    });

    expect(modalProps.isOpen).toBe(true);
  });

  it("clears isAddingToView once the request settles", async () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });

    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const onAddToView = captured[captured.length - 1].onAddToView as (
      node: FsNode
    ) => Promise<void>;

    await act(async () => {
      await onAddToView(OUT_OF_VIEW_NODE);
    });

    expect(captured[captured.length - 1].isAddingToView).toBe(false);
  });

  // Concurrent requests raced to apply against the
  // same stale baseline, silently dropping whichever path lost.
  it("ignores a second Add to view call while the first is still in flight", async () => {
    let resolveUnwrap: ((value: { unrepresentable: boolean }) => void) | null =
      null;
    unwrapMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUnwrap = resolve;
        })
    );

    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });

    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const getOnAddToView = () =>
      captured[captured.length - 1].onAddToView as (
        node: FsNode
      ) => Promise<void>;

    let firstCall: Promise<void> = Promise.resolve();
    act(() => {
      firstCall = getOnAddToView()(OUT_OF_VIEW_NODE);
    });

    // Disabled synchronously, before the request settles — this is what
    // keeps a fast second click from starting a second, competing request.
    expect(captured[captured.length - 1].isAddingToView).toBe(true);

    act(() => {
      void getOnAddToView()(OTHER_OUT_OF_VIEW_NODE);
    });

    expect(addRepositoryViewPathMock).toHaveBeenCalledTimes(1);
    expect(addRepositoryViewPathMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: "secret.txt" })
    );

    await act(async () => {
      resolveUnwrap?.({ unrepresentable: false });
      await firstCall;
    });
  });
});
