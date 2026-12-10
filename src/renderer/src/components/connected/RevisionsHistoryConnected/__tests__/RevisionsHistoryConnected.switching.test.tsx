// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Mid-switch, the selected branch is only the optimistic target; history must
// wait for the switch to settle, then load once for the branch switched to.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import { loreBranchSwitch } from "@renderer/state/actions/loreBranchSwitch";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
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
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

vi.mock("virtua", () => ({
  Virtualizer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@renderer/components/RevisionHistoryItem", () => ({
  RevisionHistoryItem: () => null,
}));

vi.mock("@renderer/state/actions/loreRevisionHistory", () => ({
  loreRevisionHistory: createAsyncThunk("lore/revisionHistory", () => {
    throw new Error("no api");
  }),
}));

const { RevisionsHistoryConnected } =
  await import("../RevisionsHistoryConnected");

const REPO_PATH = "/repos/switching";
const REPO_ID = "repo-switching";
const OLD_BRANCH = "branch-old";
const NEW_BRANCH = "branch-new";
const SWITCH_ARGS = {
  repositoryPath: REPO_PATH,
  repositoryId: REPO_ID,
  branch: "feature",
  showProgress: true,
};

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

let recorded: UnknownAction[] = [];

const makeStore = () =>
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
              [OLD_BRANCH]: { id: OLD_BRANCH, name: "main" },
              [NEW_BRANCH]: { id: NEW_BRANCH, name: "feature" },
            },
            remote: {},
          },
        },
      },
    } as never,
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(
        () => (next) => (action) => {
          recorded.push(action as UnknownAction);
          return next(action);
        }
      ),
  });

const historyFetches = () =>
  recorded.filter(
    (action) => action.type === "lore/revisionHistory/pending"
  ) as Array<UnknownAction & { meta: { arg: { branch: string } } }>;

const staleMarks = () =>
  recorded.filter(
    (action) =>
      typeof action.type === "string" &&
      action.type.includes("markBranchRevisionsStale")
  );

describe("RevisionsHistoryConnected during a branch switch", () => {
  beforeEach(() => {
    recorded = [];
  });

  it("f26911-3: shows 'Switching branch…' and fetches history only after the switch, for the new branch", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
      store.dispatch(loreBranchSwitch.pending("switch-1", SWITCH_ARGS));
    });
    recorded = [];

    render(
      <I18nextProvider i18n={i18n}>
        <Provider store={store}>
          <RevisionsHistoryConnected />
        </Provider>
      </I18nextProvider>
    );

    expect(screen.getByRole("status").textContent).toBe("Switching branch…");
    expect(historyFetches()).toHaveLength(0);
    expect(staleMarks()).toHaveLength(0);

    act(() => {
      store.dispatch(
        loreBranchSwitch.fulfilled(undefined, "switch-1", SWITCH_ARGS)
      );
    });

    expect(screen.queryByText("Switching branch…")).toBeNull();
    expect(staleMarks()).toHaveLength(1);
    expect(historyFetches().length).toBeGreaterThan(0);
    for (const fetch of historyFetches()) {
      expect(fetch.meta.arg.branch).toBe(NEW_BRANCH);
    }
  });
});
