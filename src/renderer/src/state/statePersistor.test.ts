// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { PERSISTED_SLICE_KEYS } from "@shared/reduxStateSlices";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loreBranchList,
  loreBranchListStarted,
} from "./actions/loreBranchList";
import { selectPersistableState } from "./selectPersistableState";
import authReducer from "./slices/authSlice";
import branchesReducer, {
  loreBranchListBegin,
  loreBranchListEnd,
  loreBranchListEntries,
} from "./slices/branchesSlice";
import globalReducer, {
  setLastUsedRepositoryLocation,
} from "./slices/globalSlice";
import pendingViewApplyReducer, {
  clearPendingViewApply,
  setPendingViewApply,
} from "./slices/pendingViewApplySlice";
import repositoriesReducer from "./slices/repositoriesSlice";
import repositoryViewReducer from "./slices/repositoryViewSlice";
import serversReducer from "./slices/serversSlice";
import usersReducer from "./slices/usersSlice";

import type { SliceRepository } from "./slices/repositoriesSlice";
import type * as StatePersistorModule from "./statePersistor";
import type { RootState } from "./store";
import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";
import type { UnknownAction } from "@reduxjs/toolkit";
import type {
  ReduxStateSlices,
  SaveReduxStateSyncResult,
} from "@shared/reduxStateSlices";

type TestStore = {
  getState: () => RootState;
  dispatch: (action: UnknownAction) => unknown;
  subscribe: (listener: () => void) => () => void;
};

// Rebuilt per test in beforeEach. A store made inside the mock factory leaked
// state from one test into the next despite vi.resetModules.
const current = vi.hoisted(() => ({ store: undefined as unknown }));

// The real store builds the whole app on import; the persisted slices' own
// reducers are enough here, plus a way to swap in a hand-built state.
vi.mock("./store", () => {
  const live = () => current.store as TestStore;
  return {
    store: {
      getState: () => live().getState(),
      dispatch: (action: UnknownAction) => live().dispatch(action),
      subscribe: (listener: () => void) => live().subscribe(listener),
    },
  };
});

const REPLACE_STATE = "test/replaceState";

const combined = combineReducers({
  global: globalReducer,
  auth: authReducer,
  branches: branchesReducer,
  users: usersReducer,
  servers: serversReducer,
  repositories: repositoriesReducer,
  repositoryView: repositoryViewReducer,
  pendingViewApply: pendingViewApplyReducer,
});
type CombinedState = ReturnType<typeof combined>;

const createTestStore = (): TestStore =>
  configureStore({
    reducer: (
      state: CombinedState | undefined,
      action: UnknownAction
    ): CombinedState =>
      action.type === REPLACE_STATE
        ? (action.payload as CombinedState)
        : combined(state, action),
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  }) as unknown as TestStore;

type Persistor = typeof StatePersistorModule;

let persistor: Persistor;
let store: TestStore;
let unsubscribe: (() => void) | undefined;

const api = {
  saveReduxState: vi.fn(async (_slices: ReduxStateSlices) => undefined),
  saveReduxStateSync: vi.fn(
    (_slices: ReduxStateSlices): SaveReduxStateSyncResult => ({ ok: true })
  ),
  recordObservability: vi.fn(),
};

const sentKeys = () =>
  api.saveReduxState.mock.calls.map(([slices]) => Object.keys(slices).sort());

const replaceState = (update: (state: RootState) => RootState) =>
  store.dispatch({ type: REPLACE_STATE, payload: update(store.getState()) });

beforeEach(async () => {
  // Fresh modules: the persistor and the selectors remember what they last
  // saw, and every test starts as a fresh boot.
  vi.resetModules();
  store = createTestStore();
  current.store = store;
  persistor = await import("./statePersistor");
  api.saveReduxState.mockReset().mockResolvedValue(undefined);
  api.saveReduxStateSync.mockReset().mockReturnValue({ ok: true });
  api.recordObservability.mockReset();
  Object.assign(window, { api });
});

afterEach(() => {
  // Each test's beforeunload listener must not answer the next test's event.
  unsubscribe?.();
  unsubscribe = undefined;
  vi.useRealTimers();
});

const REPO_KEY = "repo-key";

const repository = (
  overrides: Partial<SliceRepository> = {}
): SliceRepository => ({
  id: "repo-1",
  repositoryPath: "/repos/game",
  repositoryName: "game",
  statusRevision: {
    branch: "main",
    revision: "rev-1",
  } as SliceRepository["statusRevision"],
  statusFiles: [],
  ignoredPaths: [],
  outOfViewPaths: [],
  orgName: null,
  serverUrl: null,
  ...overrides,
});

const withRepository = (repo: SliceRepository) => (state: RootState) => ({
  ...state,
  repositories: {
    ...state.repositories,
    list: { ...state.repositories.list, [REPO_KEY]: repo },
  },
});

const repoId = "repo-1";
const metadata = { repositoryId: repoId };

const branchEntry = (latest: string): LoreBranchListEntryEventData =>
  ({
    id: "b1",
    name: "feature/x",
    location: LoreBranchLocation.LOCAL,
    category: "feature",
    latest,
    stack: [
      { branch: "main", revision: "rev-1" },
      { branch: "root", revision: "rev-0" },
    ],
    creator: "user-hash",
    created: 1_728_900_000_000,
  }) as unknown as LoreBranchListEntryEventData;

// One local listing, start to end, delivering the given entries afresh.
const listBranches = (
  commandId: string,
  entries: LoreBranchListEntryEventData[]
) => {
  const arg = { repositoryId: repoId, location: "local", path: "/repos/game" };
  store.dispatch({
    type: loreBranchList.pending.type,
    meta: { arg, requestId: commandId },
  });
  store.dispatch(
    loreBranchListStarted({
      repositoryId: repoId,
      location: "local",
      commandId,
    })
  );
  store.dispatch(
    loreBranchListBegin({
      commandId,
      metadata,
      event: {
        tag: LoreEventTag.BRANCH_LIST_BEGIN,
        tagName: "branchListBegin",
        userContext: 0,
        data: { location: LoreBranchLocation.LOCAL },
      } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
    })
  );
  store.dispatch(
    loreBranchListEntries({
      commandId,
      metadata,
      events: entries.map(
        (data) =>
          ({
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "branchListEntry",
            userContext: 0,
            data: { ...data },
          }) as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY]
      ),
    })
  );
  store.dispatch(
    loreBranchListEnd({
      commandId,
      metadata,
      event: {
        tag: LoreEventTag.BRANCH_LIST_END,
        tagName: "branchListEnd",
        userContext: 0,
        data: { location: LoreBranchLocation.LOCAL },
      } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
    })
  );
  store.dispatch({
    type: loreBranchList.fulfilled.type,
    meta: { arg, requestId: commandId },
  });
};

describe("statePersist", () => {
  it("f26999-2: the first save after boot sends every persisted slice", async () => {
    await persistor.statePersist();

    expect(sentKeys()).toEqual([[...PERSISTED_SLICE_KEYS].sort()]);
  });

  it("f26999-2: a save after a change to one slice sends only that slice", async () => {
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    store.dispatch(setLastUsedRepositoryLocation("/repos"));
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["global"]]);
    expect(api.saveReduxState.mock.calls[0][0].global).toMatchObject({
      lastUsedRepositoryLocation: "/repos",
    });
  });

  it("f26999-2: a save with nothing changed sends nothing", async () => {
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    await persistor.statePersist();

    expect(api.saveReduxState).not.toHaveBeenCalled();
  });

  it("f26999-2: sends a slice again after its save failed", async () => {
    await persistor.statePersist();
    store.dispatch(setLastUsedRepositoryLocation("/repos"));
    api.saveReduxState.mockClear().mockRejectedValueOnce(new Error("busy"));

    await expect(persistor.statePersist()).rejects.toThrow("busy");
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["global"], ["global"]]);
  });

  it("f26999-3: a status refresh that changes no persisted field sends nothing", async () => {
    replaceState(withRepository(repository()));
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    // A refresh rebuilds the entry: new status arrays, a new but equal
    // statusRevision, and this session's command ids.
    replaceState(
      withRepository(
        repository({
          statusFiles: [
            { path: "a.txt" },
          ] as unknown as SliceRepository["statusFiles"],
          ignoredPaths: ["node_modules"],
          outOfViewPaths: ["Out"],
          activeViewRules: ["/Content"],
          scanCommandId: "scan-2",
          currentUserRequestId: "req-2",
        })
      )
    );
    await persistor.statePersist();

    expect(api.saveReduxState).not.toHaveBeenCalled();
  });

  it("f26999-3: a status refresh that changes a persisted field sends repositories", async () => {
    replaceState(withRepository(repository()));
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    replaceState(withRepository(repository({ fileCount: 42 })));
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["repositories"]]);
  });

  it("f26999-3: a branch listing start and end that change no persisted field send nothing", async () => {
    listBranches("list-1", [branchEntry("rev-2")]);
    await persistor.statePersist();
    api.saveReduxState.mockClear();
    const before = store.getState().branches.list[repoId];

    listBranches("list-2", [branchEntry("rev-2")]);
    await persistor.statePersist();

    // The listing did replace the entry, so the check is not trivially true.
    expect(store.getState().branches.list[repoId]).not.toBe(before);
    expect(api.saveReduxState).not.toHaveBeenCalled();
  });

  it("f26999-3: a relist of the same branches in another order sends nothing", async () => {
    const first = branchEntry("rev-2");
    const second = {
      ...branchEntry("rev-2"),
      id: "b2",
      name: "feature/y",
    } as LoreBranchListEntryEventData;
    listBranches("list-1", [first, second]);
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    listBranches("list-2", [second, first]);
    await persistor.statePersist();

    // The live ids keep the relist's order; only the saved form is sorted.
    expect(
      store.getState().branches.list[repoId].lastFetchedBranchesIds?.local
    ).toEqual(["b2", "b1"]);
    expect(api.saveReduxState).not.toHaveBeenCalled();
  });

  it("f26999-3: archiving a parent re-cuts an unchanged child's saved stack to the next saved ancestor", async () => {
    const stack = [
      { branch: "B", revision: "rev-b" },
      { branch: "main", revision: "rev-main" },
    ];
    const main = { id: "main", name: "main", stack: [] };
    const parent = { id: "B", name: "B", stack: [] };
    const child = { id: "C", name: "C", stack };
    const withLocal =
      (local: Record<string, unknown>) =>
      (state: RootState): RootState => ({
        ...state,
        branches: {
          ...state.branches,
          list: {
            [repoId]: { local, remote: {}, isListingBranches: false },
          } as unknown as RootState["branches"]["list"],
        },
      });
    replaceState(withLocal({ main, B: parent, C: child }));
    await persistor.statePersist();
    expect(
      (api.saveReduxState.mock.calls[0][0].branches as RootState["branches"])
        .list[repoId].local.C.stack
    ).toEqual([stack[0]]);
    api.saveReduxState.mockClear();

    // B is archived; C is the very same entry object as before.
    replaceState(withLocal({ main, C: child }));
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["branches"]]);
    expect(
      (api.saveReduxState.mock.calls[0][0].branches as RootState["branches"])
        .list[repoId].local.C.stack
    ).toEqual(stack);

    api.saveReduxState.mockClear();
    await persistor.statePersist();
    expect(api.saveReduxState).not.toHaveBeenCalled();
  });

  it("f26999-3: a branch listing that changes a branch sends branches, trimmed", async () => {
    // b1's parent is listed too, so its saved stack stops at that parent.
    const main = {
      ...branchEntry("rev-1"),
      id: "main",
      name: "main",
      stack: [],
    } as LoreBranchListEntryEventData;
    listBranches("list-1", [main, branchEntry("rev-2")]);
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    listBranches("list-2", [main, branchEntry("rev-3")]);
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["branches"]]);
    const sent = api.saveReduxState.mock.calls[0][0]
      .branches as RootState["branches"];
    expect(sent.list[repoId].local.b1).toMatchObject({
      latest: "rev-3",
      stack: [{ branch: "main", revision: "rev-1" }],
    });
  });
});

describe("subscribeStatePersist", () => {
  const unload = () => window.dispatchEvent(new Event("beforeunload"));

  it("f26999-5: quitting saves a change made in the last second before quit", async () => {
    vi.useFakeTimers();
    unsubscribe = persistor.subscribeStatePersist();
    store.dispatch(setLastUsedRepositoryLocation("/first"));
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(api.saveReduxState).toHaveBeenCalledTimes(1));
    // Drains the queue, so the debounced save has updated what was last saved.
    await persistor.statePersist();
    api.saveReduxState.mockClear();

    store.dispatch(setLastUsedRepositoryLocation("/just-before-quit"));
    await vi.advanceTimersByTimeAsync(500);
    expect(api.saveReduxState).not.toHaveBeenCalled();

    unload();

    expect(api.saveReduxStateSync).toHaveBeenCalledTimes(1);
    const [sent] = api.saveReduxStateSync.mock.calls[0];
    expect(Object.keys(sent)).toEqual(["global"]);
    expect(sent.global).toMatchObject({
      lastUsedRepositoryLocation: "/just-before-quit",
    });

    // The pending debounced save was cancelled.
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.saveReduxState).not.toHaveBeenCalled();
    expect(api.saveReduxStateSync).toHaveBeenCalledTimes(1);
  });

  it("f26999-5: an unload with nothing changed sends nothing", async () => {
    unsubscribe = persistor.subscribeStatePersist();
    await persistor.statePersist();

    unload();

    expect(api.saveReduxStateSync).not.toHaveBeenCalled();
  });

  it("f26999-5: a failed save on unload leaves its slices for the next save", async () => {
    unsubscribe = persistor.subscribeStatePersist();
    await persistor.statePersist();
    api.saveReduxState.mockClear();
    store.dispatch(setLastUsedRepositoryLocation("/repos"));
    api.saveReduxStateSync.mockReturnValueOnce({ ok: false, error: "busy" });

    unload();
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["global"]]);
  });

  it("f26999-5: an async save finishing after a vetoed unload's save does not hide a later change", async () => {
    const pending = {
      repositoryPath: "/repos/game",
      repositoryId: "repo-1",
      view: { kind: "custom" as const, name: null, rules: ["/Content"] },
    };
    unsubscribe = persistor.subscribeStatePersist();
    await persistor.statePersist();
    store.dispatch(setPendingViewApply(pending));
    await persistor.statePersist();

    // Save A (no apply pending) is still waiting on main...
    store.dispatch(clearPendingViewApply());
    const cleared = store.getState().pendingViewApply;
    let finishSaveA: () => void = () => undefined;
    api.saveReduxState.mockClear().mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          finishSaveA = () => resolve(undefined);
        })
    );
    const saveA = persistor.statePersist();
    await vi.waitFor(() => expect(api.saveReduxState).toHaveBeenCalledTimes(1));

    // ...when an apply starts and an unload saves B (the marker) at once.
    // The unload is vetoed, so the session goes on.
    store.dispatch(
      setPendingViewApply({
        ...pending,
        view: { ...pending.view, rules: ["/Audio"] },
      })
    );
    unload();
    expect(Object.keys(api.saveReduxStateSync.mock.calls[0][0])).toEqual([
      "pendingViewApply",
    ]);
    finishSaveA();
    await saveA;

    // Clearing again returns the slice to A's very value. Disk holds B, so it
    // must be written; a baseline moved back to A by the late completion would
    // skip it and leave the marker on disk.
    api.saveReduxState.mockClear();
    replaceState((state) => ({ ...state, pendingViewApply: cleared }));
    await persistor.statePersist();

    expect(sentKeys()).toEqual([["pendingViewApply"]]);
    expect(api.saveReduxState.mock.calls[0][0].pendingViewApply).toEqual({
      pending: null,
    });
  });

  it("f26999-5: unsubscribing removes the unload save", async () => {
    const stop = persistor.subscribeStatePersist();
    await persistor.statePersist();
    store.dispatch(setLastUsedRepositoryLocation("/repos"));

    stop();
    unload();

    expect(api.saveReduxStateSync).not.toHaveBeenCalled();
  });
});
describe("statePersist observability", () => {
  it("sends exactly one stateSaveSend with a finite non-negative sendMs", async () => {
    await persistor.statePersist();

    expect(api.recordObservability).toHaveBeenCalledOnce();
    const [payload] = api.recordObservability.mock.calls[0];
    expect(payload.kind).toBe("stateSaveSend");
    expect(Number.isFinite(payload.sendMs)).toBe(true);
    expect(payload.sendMs).toBeGreaterThanOrEqual(0);
  });

  it("saves the persistable slices of the store state", async () => {
    await persistor.statePersist();

    expect(api.saveReduxState).toHaveBeenCalledOnce();
    expect(api.saveReduxState).toHaveBeenCalledWith(
      selectPersistableState(store.getState())
    );
  });

  it("records nothing when nothing is sent", async () => {
    await persistor.statePersist();
    api.recordObservability.mockClear();

    await persistor.statePersist();

    expect(api.saveReduxState).toHaveBeenCalledOnce();
    expect(api.recordObservability).not.toHaveBeenCalled();
  });

  it("records nothing for the save on unload", async () => {
    unsubscribe = persistor.subscribeStatePersist();
    await persistor.statePersist();
    store.dispatch(setLastUsedRepositoryLocation("/repos"));
    api.recordObservability.mockClear();

    window.dispatchEvent(new Event("beforeunload"));

    expect(api.saveReduxStateSync).toHaveBeenCalledOnce();
    expect(api.recordObservability).not.toHaveBeenCalled();
  });

  it("does not resolve until the save resolves", async () => {
    let resolveSave = (): void => undefined;
    api.saveReduxState.mockReturnValue(
      new Promise<undefined>((resolve) => {
        resolveSave = () => resolve(undefined);
      })
    );
    let settled = false;

    const persisting = persistor.statePersist().then(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(api.saveReduxState).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(settled).toBe(false);

    resolveSave();
    await persisting;
    expect(settled).toBe(true);
  });

  it("still resolves when recordObservability is missing", async () => {
    Object.assign(window, { api: { ...api, recordObservability: undefined } });

    await expect(persistor.statePersist()).resolves.toBeUndefined();
    expect(api.saveReduxState).toHaveBeenCalledOnce();
  });

  it("still resolves when recordObservability throws", async () => {
    api.recordObservability.mockImplementation(() => {
      throw new Error("ipc down");
    });

    await expect(persistor.statePersist()).resolves.toBeUndefined();
    expect(api.saveReduxState).toHaveBeenCalledOnce();
  });
});
