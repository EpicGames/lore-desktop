// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Rows still showing the previous result must not count as this operation's
// first visible paint.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import archivedBranchesReducer from "@renderer/state/slices/archivedBranchesSlice";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import globalReducer from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer, {
  loreRevisionHistoryEntries,
  selectRevisionsBranch,
} from "@renderer/state/slices/revisionsSlice";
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

vi.mock("@renderer/components/RevisionHistoryItem", () => ({
  RevisionHistoryItem: () => null,
}));

let resolvers: Array<() => void> = [];
vi.mock("@renderer/state/actions/loreRevisionHistory", () => ({
  loreRevisionHistory: createAsyncThunk(
    "lore/revisionHistory",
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

const { RevisionsHistoryConnected } =
  await import("../RevisionsHistoryConnected");

const REPO_PATH = "/repos/first-visible";
const REPO_ID = "repo-first-visible";
const ZERO_HASH = "0".repeat(64);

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
    repositoryName: "first-visible",
    statusRevision: {
      repository: REPO_ID,
      branch: "branch-a",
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

const cachedRevision = (branchId: string, revision: string) =>
  loreRevisionHistoryEntries({
    entries: [
      {
        event: {
          revision,
          revisionNumber: 1,
          parent: [ZERO_HASH, ZERO_HASH],
        },
        metadata: {
          repositoryId: REPO_ID,
          branch: branchId,
          branchKey: branchId,
          message: "message",
          timestamp: "1",
        },
      },
    ],
  } as never);

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      global: globalReducer,
      archivedBranches: archivedBranchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

function setup(cachedBranches: string[]) {
  const store = makeStore();
  act(() => {
    store.dispatch(statusRead);
    for (const branchId of cachedBranches) {
      store.dispatch(cachedRevision(branchId, `${branchId}-rev`));
    }
    store.dispatch(selectRevisionsBranch("branch-viewed"));
  });
  render(
    <Provider store={store}>
      <RevisionsHistoryConnected
        scrollElement={document.createElement("div")}
      />
    </Provider>
  );
  return store;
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

describe("RevisionsHistoryConnected first visible", () => {
  it("marks nothing for cached rows until the result has landed", async () => {
    setup(["branch-viewed"]);
    const [operation] = opened;

    paint();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();

    await landResults();
    paint();
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });

  it("resets readiness when a new operation is installed", async () => {
    const store = setup(["branch-viewed", "branch-other"]);
    await landResults();
    paint();

    act(() => {
      store.dispatch(selectRevisionsBranch("branch-other"));
    });
    const next = opened[opened.length - 1];
    expect(next).not.toBe(opened[0]);

    paint();
    expect(next.markFirstVisible).not.toHaveBeenCalled();

    await landResults();
    paint();
    expect(next.markFirstVisible).toHaveBeenCalledTimes(1);
  });

  it("marks an empty successful result after paint", async () => {
    setup([]);
    const [operation] = opened;

    paint();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();

    await landResults();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
    paint();
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });
});
