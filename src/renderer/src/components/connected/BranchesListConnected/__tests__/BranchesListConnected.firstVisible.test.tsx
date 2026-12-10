// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Rows still showing the previous result must not count as this operation's
// first visible paint.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import archivedBranchesReducer from "@renderer/state/slices/archivedBranchesSlice";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import globalReducer from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import usersReducer from "@renderer/state/slices/usersSlice";
import { render } from "@testing-library/react";
import { Children, act } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as OperationModule from "@renderer/observability/operation";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { ComponentType, ReactNode } from "react";

// Wraps each child in the item component, as virtua does once it has measured.
vi.mock("virtua", () => ({
  Virtualizer: ({
    children,
    item: Item,
  }: {
    children: ReactNode;
    item: ComponentType<{ style: object; children: ReactNode }>;
  }) => (
    <>
      {Children.map(children, (child) => (
        <Item style={{}}>{child}</Item>
      ))}
    </>
  ),
}));

vi.mock("@renderer/components/BranchListItem", () => ({
  BranchListItem: () => null,
}));

let resolvers: Array<() => void> = [];
vi.mock("@renderer/state/actions/loreBranchList", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  loreBranchList: createAsyncThunk(
    "lore/branchList",
    () => new Promise<void>((resolve) => resolvers.push(resolve))
  ),
}));

const opened: OperationModule.OperationHandle[] = [];
vi.mock("@renderer/observability/operation", async (importOriginal) => ({
  ...(await importOriginal<typeof OperationModule>()),
  openOperation: () => {
    const operation = {
      markFirstVisible: vi.fn(),
      settleWhenVisible: vi.fn(),
      settle: vi.fn(),
      isDone: () => false,
    } as unknown as OperationModule.OperationHandle;
    opened.push(operation);
    return operation;
  },
}));

const { BranchesListConnected } = await import("../BranchesListConnected");

const REPO_PATH = "/repos/branches-first-visible";
const REPO_ID = "repo-branches-first-visible";

let frames: (() => void)[];
let tasks: (() => void)[];

class FakeMessageChannel {
  port1 = { onmessage: null as (() => void) | null, close: vi.fn() };
  port2 = {
    postMessage: () => tasks.push(() => this.port1.onmessage?.()),
    close: vi.fn(),
  };
}

function paint() {
  act(() => {
    const pendingFrames = frames;
    frames = [];
    for (const frame of pendingFrames) frame();
    const pendingTasks = tasks;
    tasks = [];
    for (const task of pendingTasks) task();
  });
}

async function landResults() {
  await act(async () => {
    const pending = resolvers;
    resolvers = [];
    for (const resolve of pending) resolve();
  });
}

const statusRead = loreLoadRepository.fulfilled(
  {
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    repositoryName: "branches-first-visible",
    statusRevision: {
      repository: REPO_ID,
      branch: "branch-main",
      branchName: "main",
      revision: "rev-1",
      revisionNumber: 1,
      revisionLocal: "rev-1",
      revisionLocalNumber: 1,
    },
    statusFiles: [],
    ignoredPaths: [],
    orgName: null,
    serverUrl: null,
  } as unknown as SliceRepository,
  "req",
  { path: REPO_PATH }
);

const branch = (id: string, name: string) =>
  ({ id, name, localRevision: "rev-1", remoteRevision: "rev-1" }) as never;

const makeStore = (local: Record<string, never>) =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      global: globalReducer,
      archivedBranches: archivedBranchesReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    preloadedState: {
      branches: {
        ...branchesInitialState,
        list: {
          [REPO_ID]: { local, remote: {}, isListingBranches: false },
        },
      },
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

function setup(local: Record<string, never>) {
  const store = makeStore(local);
  act(() => {
    store.dispatch(statusRead);
  });
  render(
    <Provider store={store}>
      <BranchesListConnected currentBranch={null} />
    </Provider>
  );
}

beforeEach(() => {
  frames = [];
  tasks = [];
  resolvers = [];
  opened.length = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("MessageChannel", FakeMessageChannel);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BranchesListConnected first visible", () => {
  it("marks nothing for cached rows until the result has landed", async () => {
    setup({ "branch-main": branch("branch-main", "main") });
    const [operation] = opened;

    paint();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();

    await landResults();
    paint();
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });

  it("marks an empty successful result after paint", async () => {
    setup({});
    const [operation] = opened;

    paint();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();

    await landResults();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
    paint();
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });
});
