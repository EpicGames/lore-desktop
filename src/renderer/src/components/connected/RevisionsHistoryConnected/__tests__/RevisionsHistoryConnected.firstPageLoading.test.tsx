// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The first page of revisions shows a loading row immediately, without waiting
// on the branch list or the fetch, and clears it once the fetches settle.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import { loreRevisionHistory } from "@renderer/state/actions/loreRevisionHistory";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import globalReducer from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import usersReducer from "@renderer/state/slices/usersSlice";
import i18n from "@renderer/utils/i18n";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

vi.mock("virtua", () => ({
  Virtualizer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@renderer/components/RevisionHistoryItem", () => ({
  RevisionHistoryItem: () => null,
}));

vi.mock("@renderer/state/actions/loreRevisionHistory", () => ({
  loreRevisionHistory: createAsyncThunk(
    "lore/revisionHistory",
    () => new Promise<void>(() => {})
  ),
}));

const { RevisionsHistoryConnected } =
  await import("../RevisionsHistoryConnected");

const REPO_PATH = "/repos/switching";
const REPO_ID = "repo-switching";
const OLD_BRANCH = "branch-old";

const statusRead = () =>
  loreLoadRepository.fulfilled(
    {
      id: REPO_ID,
      repositoryPath: REPO_PATH,
      repositoryName: "switching",
      statusRevision: {
        repository: REPO_ID,
        branch: OLD_BRANCH,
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

const makeStore = (extraBranches: Record<string, unknown> = {}) =>
  configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    preloadedState: {
      branches: {
        ...branchesInitialState,
        list: {
          [REPO_ID]: {
            local: {
              ...extraBranches,
              [OLD_BRANCH]: { id: OLD_BRANCH, name: "main" },
            },
            remote: {},
          },
        },
      },
    } as never,
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(
        () => (next) => (action) => next(action)
      ),
  });

const renderList = (store: ReturnType<typeof makeStore>) =>
  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <RevisionsHistoryConnected />
      </Provider>
    </I18nextProvider>
  );

describe("RevisionsHistoryConnected first-page loading", () => {
  it("shows the loading row as soon as the first page is requested", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
    });
    renderList(store);

    expect(screen.getByRole("status").textContent).toBe("Loading revisions…");
    expect(store.getState().revisions.pendingFirstPageReads).toBeGreaterThan(0);
  });

  it("does not wait for a 12,000-branch list before showing it", () => {
    const local: Record<string, unknown> = {};
    for (let i = 0; i < 12_000; i++) {
      local[`b${i}`] = { id: `b${i}`, name: `branch-${i}` };
    }
    local[OLD_BRANCH] = { id: OLD_BRANCH, name: "main" };
    const store = makeStore(local);
    act(() => {
      store.dispatch(statusRead());
    });
    const started = performance.now();
    renderList(store);
    expect(screen.getByRole("status").textContent).toBe("Loading revisions…");
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("revisionsSlice first-page read counter", () => {
  const arg = (extra: object = {}) => ({
    repositoryId: REPO_ID,
    path: REPO_PATH,
    surface: "revisionsPage" as const,
    ...extra,
  });

  it("counts only revisions-page reads without a paging cursor and never goes negative", () => {
    let state = revisionsReducer(undefined, { type: "init" });
    const pending = (a: object, id: string) =>
      loreRevisionHistory.pending(id, a as never);
    state = revisionsReducer(state, pending(arg(), "a"));
    state = revisionsReducer(state, pending(arg({ fromRevision: "x" }), "b"));
    state = revisionsReducer(
      state,
      pending({ ...arg(), surface: undefined }, "c")
    );
    expect(state.pendingFirstPageReads).toBe(1);

    state = revisionsReducer(
      state,
      loreRevisionHistory.fulfilled(
        { stoppedAtCache: false },
        "a",
        arg() as never
      )
    );
    expect(state.pendingFirstPageReads).toBe(0);
    state = revisionsReducer(
      state,
      loreRevisionHistory.rejected(new Error("x"), "a", arg() as never)
    );
    expect(state.pendingFirstPageReads).toBe(0);
  });
});
