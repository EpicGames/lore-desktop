// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// BranchListItem's comparator compares onItemDoubleClick; an unstable identity
// would re-render every branch row per status read.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import archivedBranchesReducer from "@renderer/state/slices/archivedBranchesSlice";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import usersReducer from "@renderer/state/slices/usersSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const captured: Array<Record<string, unknown>> = [];

vi.mock("@renderer/components/BranchListItem", () => ({
  BranchListItem: (props: Record<string, unknown>) => {
    captured.push(props);
    return null;
  },
}));

// virtua measures the DOM to decide what to mount; jsdom needs children direct.
vi.mock("virtua", () => ({
  Virtualizer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const { BranchesListConnected } = await import("../BranchesListConnected");

const REPO_PATH = "/repos/branch-identity";
const REPO_ID = "repo-branch-identity";

const makeFile = (path: string, flagStaged = 0) =>
  ({
    path,
    size: 1,
    action: 2,
    type: 1,
    flagStaged,
    flagMerged: 0,
    flagConflict: 0,
    flagConflictUnresolved: 0,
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
      repositoryName: "branch-identity",
      statusRevision: {
        repository: REPO_ID,
        branch: "branch-main",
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

const branch = (id: string, name: string) =>
  ({ id, name, localRevision: "rev-1", remoteRevision: "rev-1" }) as never;

const makeStore = () =>
  configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      archivedBranches: archivedBranchesReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: { local: true, remote: true, archived: false },
      },
      branches: {
        ...branchesInitialState,
        selectedBranchId: "branch-main",
        list: {
          [REPO_ID]: {
            local: {
              "branch-main": branch("branch-main", "main"),
              "branch-feature": branch("branch-feature", "feature"),
            },
            remote: {},
            isListingBranches: false,
          },
        },
      },
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

describe("BranchesListConnected callback identity", () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it("keeps onItemDoubleClick stable across a byte-identical status read", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")]));
    });
    render(
      <Provider store={store}>
        <BranchesListConnected />
      </Provider>
    );

    expect(captured.length).toBeGreaterThan(0);
    const first = captured[captured.length - 1];
    const rendersBefore = captured.length;

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts", 1)]));
    });

    // The staged flag flips, so rows must re-render for the check to mean anything.
    expect(captured.length).toBeGreaterThan(rendersBefore);

    expect(captured[captured.length - 1].onItemDoubleClick).toBe(
      first.onItemDoubleClick
    );
  });
});
