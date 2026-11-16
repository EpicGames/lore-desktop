// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Reload must target the branch the revisions list is showing (the dropdown
// override), not the repo's current branch, and must cancel in-flight
// revisionsPage reads before refetching.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer, {
  clearBranchRevisions,
  selectRevisionsBranch,
} from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import usersReducer from "@renderer/state/slices/usersSlice";
import { registerCancellableRead } from "@renderer/utils/loreReadCancellation";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReloadRevisionsButtonConnected } from "../ReloadRevisionsButtonConnected";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// revisionsSlice now imports applyRepositoryView (for its
// reconcileAppliedRepositoryView matchers), which imports the real
// @renderer/utils/i18n — its module-level i18next.init() needs
// initReactI18next, which this file's react-i18next mock above doesn't
// provide. Mocking the i18n module directly avoids that real init entirely,
// matching the pattern used elsewhere (e.g. branchMergeAlertMiddleware.test.ts).
vi.mock("@renderer/utils/i18n", () => ({
  default: { t: (key: string) => key },
}));

vi.mock("@epicgames/eds-react", () => ({
  ArrowRotateRightIcon: () => null,
  Button: (props: { onClick: () => void }) => (
    <button onClick={props.onClick}>reload</button>
  ),
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const REPO_PATH = "/repos/reload-button";
const REPO_ID = "repo-reload-button";
const CURRENT_BRANCH = "branch-current";
const VIEWED_BRANCH = "branch-viewed";

const statusRead = () =>
  loreLoadRepository.fulfilled(
    {
      id: REPO_ID,
      repositoryPath: REPO_PATH,
      repositoryName: "reload-button",
      statusRevision: {
        repository: REPO_ID,
        branch: CURRENT_BRANCH,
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
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(
        () => (next) => (action) => {
          recorded.push(action as UnknownAction);
          return next(action);
        }
      ),
  });

const fetchArgs = () =>
  recorded
    .filter((a) => a.type === "lore/revisionHistory/pending")
    .map(
      (a) =>
        (a as { meta: { arg: { branch?: string; surface?: string } } }).meta.arg
    );

const clearActions = () =>
  recorded.filter((a) => a.type === clearBranchRevisions.type);

const setup = () => {
  const store = makeStore();
  act(() => {
    store.dispatch(statusRead());
    store.dispatch(selectRevisionsBranch(VIEWED_BRANCH));
  });
  render(
    <Provider store={store}>
      <ReloadRevisionsButtonConnected />
    </Provider>
  );
  recorded = [];
  return store;
};

const unregisters: Array<() => void> = [];

describe("ReloadRevisionsButtonConnected", () => {
  beforeEach(() => {
    recorded = [];
  });

  afterEach(() => {
    for (const unregister of unregisters.splice(0)) unregister();
  });

  it("clears and refetches the viewed branch, not the repo's current branch", () => {
    setup();

    fireEvent.click(screen.getByText("reload"));

    const clears = clearActions();
    expect(clears).toHaveLength(1);
    expect(
      (clears[0] as { payload: { branchId: string } }).payload.branchId
    ).toBe(VIEWED_BRANCH);

    const args = fetchArgs();
    expect(args.length).toBeGreaterThan(0);
    for (const arg of args) {
      expect(arg.branch).toBe(VIEWED_BRANCH);
      expect(arg.surface).toBe("revisionsPage");
    }
  });

  it("cancels only in-flight revisionsPage reads, sparing background reads", () => {
    setup();
    const pageRead = { abort: vi.fn(), repositoryPath: REPO_PATH };
    const backgroundRead = { abort: vi.fn(), repositoryPath: REPO_PATH };
    unregisters.push(
      registerCancellableRead("revisionHistory", {
        ...pageRead,
        surface: "revisionsPage",
      }),
      registerCancellableRead("revisionHistory", backgroundRead)
    );

    fireEvent.click(screen.getByText("reload"));

    expect(pageRead.abort).toHaveBeenCalledTimes(1);
    expect(backgroundRead.abort).not.toHaveBeenCalled();
  });
});
