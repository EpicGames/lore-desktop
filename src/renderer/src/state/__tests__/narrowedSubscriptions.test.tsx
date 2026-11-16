// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// ref 22342 acceptance evidence for AC2 (narrow plucks absorb a
// statusFiles-only read) and AC4 (a branch switch replaces onFileClick, so a
// memoized row cannot keep the pre-switch closure).
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import pendingViewApplyReducer from "@renderer/state/slices/pendingViewApplySlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import repositoryViewModalReducer from "@renderer/state/slices/repositoryViewModalSlice";
import repositoryViewReducer from "@renderer/state/slices/repositoryViewSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { buildFileBrowserUrl } from "@renderer/utils/urlHelpers";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider, useSelector } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  lastLoadedRepositoryBranchNameSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "../selectors/lastLoadedRepositorySelector";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { FsNode } from "@shared/fs";

const REPO_PATH = "/repos/narrowed";
const REPO_ID = "repo-narrowed";
const ROUTER_ACTION = "@@router/CALL_HISTORY_METHOD";

const capturedTreeProps: Array<Record<string, unknown>> = [];

vi.mock("@renderer/components/FilesTree", () => ({
  FilesTree: (props: Record<string, unknown>) => {
    capturedTreeProps.push(props);
    return null;
  },
}));

vi.mock("@renderer/components/connected/FilesTreeContextMenuConnected", () => ({
  FilesTreeContextMenuConnected: () => null,
}));

const { FilesTreeConnected } =
  await import("@renderer/components/connected/FilesTreeConnected/FilesTreeConnected");
// Hoisted: importing the @epicgames/eds-react graph inside a test charges its
// transform cost to the test timeout, which flakes under a parallel suite run.
const { SyncButtonConnected } =
  await import("@renderer/components/connected/SyncButtonConnected/SyncButtonConnected");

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

const makePayload = (
  statusFiles: SliceRepository["statusFiles"],
  branchName = "main"
): SliceRepository =>
  ({
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    repositoryName: "narrowed",
    statusRevision: {
      repository: REPO_ID,
      branch: `branch-${branchName}`,
      branchName,
      revision: "rev-1",
      revisionNumber: 1,
      revisionLocal: "rev-local-1",
      revisionLocalNumber: 1,
    },
    statusFiles,
    ignoredPaths: [],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

const statusRead = (
  statusFiles: SliceRepository["statusFiles"],
  branchName = "main"
) =>
  loreLoadRepository.fulfilled(makePayload(statusFiles, branchName), "req", {
    path: REPO_PATH,
  });

let recorded: UnknownAction[] = [];

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      repositoryView: repositoryViewReducer,
      repositoryViewModal: repositoryViewModalReducer,
      pendingViewApply: pendingViewApplyReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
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

describe("AC2 — narrowed subscriptions ignore a statusFiles-only read", () => {
  it("does not re-render header / sidebar / button-bar subscribers", () => {
    const store = makeStore();
    const counts = { header: 0, sidebar: 0, buttonBar: 0 };

    // One stand-in per narrowed family: header, sidebar, button bar.
    const Header = () => {
      useSelector(lastLoadedRepositoryIdSelector);
      counts.header += 1;
      return null;
    };
    const Sidebar = () => {
      useSelector(lastLoadedRepositoryBranchNameSelector);
      counts.sidebar += 1;
      return null;
    };
    const ButtonBar = () => {
      useSelector(lastLoadedRepositoryRepositoryPathSelector);
      useSelector(lastLoadedRepositoryIsLocalOnlySelector);
      counts.buttonBar += 1;
      return null;
    };

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")]));
    });
    render(
      <Provider store={store}>
        <Header />
        <Sidebar />
        <ButtonBar />
      </Provider>
    );

    const before = { ...counts };

    // Five reads where only statusFiles changes — staging flips, no new files.
    for (let i = 0; i < 5; i++) {
      act(() => {
        store.dispatch(statusRead([makeFile("src/a.ts", i % 2)]));
      });
    }

    expect(counts.header).toBe(before.header);
    expect(counts.sidebar).toBe(before.sidebar);
    expect(counts.buttonBar).toBe(before.buttonBar);
  });

  it("still re-renders id subscribers when the repository actually changes", () => {
    const store = makeStore();
    let renders = 0;
    const Header = () => {
      useSelector(lastLoadedRepositoryIdSelector);
      renders += 1;
      return null;
    };

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")]));
    });
    render(
      <Provider store={store}>
        <Header />
      </Provider>
    );
    const before = renders;

    act(() => {
      store.dispatch(
        loreLoadRepository.fulfilled(
          {
            ...makePayload([makeFile("src/a.ts")]),
            id: "a-different-repo",
          } as unknown as SliceRepository,
          "req",
          { path: "/repos/other" }
        )
      );
    });

    expect(renders).toBeGreaterThan(before);
  });
});

describe("AC2 — a real button-bar component ignores a statusFiles-only read", () => {
  it("does not re-render SyncButtonConnected", () => {
    const store = makeStore();
    let renders = 0;

    const Probe = () => {
      renders += 1;
      return <SyncButtonConnected />;
    };

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")]));
    });
    render(
      <Provider store={store}>
        <Probe />
      </Provider>
    );
    const before = renders;

    for (let i = 0; i < 5; i++) {
      act(() => {
        store.dispatch(statusRead([makeFile("src/a.ts", i % 2)]));
      });
    }

    expect(renders).toBe(before);
  });
});

describe("AC4 — clicking a file after a branch switch uses the current branch", () => {
  beforeEach(() => {
    capturedTreeProps.length = 0;
    recorded = [];
  });

  it("navigates with the new branch, not the pre-switch one", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")], "main"));
    });
    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );

    const beforeSwitch = capturedTreeProps[capturedTreeProps.length - 1];

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")], "feature-x"));
    });

    const afterSwitch = capturedTreeProps[capturedTreeProps.length - 1];

    expect(afterSwitch.onFileClick).not.toBe(beforeSwitch.onFileClick);

    recorded = [];
    const onFileClick = afterSwitch.onFileClick as (node: FsNode) => void;
    act(() => {
      onFileClick({
        relativePath: "src/a.ts",
        type: "file",
      } as unknown as FsNode);
    });

    const navigation = recorded.find((a) => a.type === ROUTER_ACTION);
    expect(navigation).toMatchObject({
      payload: {
        method: "push",
        args: [buildFileBrowserUrl(REPO_ID, "feature-x", "src/a.ts")],
      },
    });
  });

  it("the pre-switch closure is the one that would have navigated wrongly", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")], "main"));
    });
    render(
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    );
    const stale = capturedTreeProps[capturedTreeProps.length - 1]
      .onFileClick as (node: FsNode) => void;

    act(() => {
      store.dispatch(statusRead([makeFile("src/a.ts")], "feature-x"));
    });

    recorded = [];
    act(() => {
      stale({ relativePath: "src/a.ts", type: "file" } as unknown as FsNode);
    });

    // Documents the bug this AC is about: the old closure still builds the old
    // URL. The fix is that the comparator replaces it, so it is never called.
    expect(recorded.find((a) => a.type === ROUTER_ACTION)).toMatchObject({
      payload: { args: [buildFileBrowserUrl(REPO_ID, "main", "src/a.ts")] },
    });
  });
});
