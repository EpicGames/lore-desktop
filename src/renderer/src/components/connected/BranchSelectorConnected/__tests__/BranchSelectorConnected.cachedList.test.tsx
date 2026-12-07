// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
  loreBranchListBegin,
  loreBranchListEntries,
} from "@renderer/state/slices/branchesSlice";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import i18n from "@renderer/utils/i18n";
import { cancelReads } from "@renderer/utils/loreReadCancellation";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BranchSelectorConnected } from "../BranchSelectorConnected";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { IInitialStateType } from "@renderer/state/slices/branchesSlice";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

let repoCounter = 0;

const branch = (id: string, name: string): LoreBranchListEntryEventData =>
  ({
    id,
    name,
    location: LoreBranchLocation.LOCAL,
    category: "feature",
    latest: "rev-1",
    stack: [],
    creator: "user-hash",
    created: 1728900000000,
    isCurrent: false,
  }) as LoreBranchListEntryEventData;

const renderSelector = (
  entry: Partial<IInitialStateType["list"][string]>,
  container?: HTMLElement
) => {
  repoCounter += 1;
  const repositoryId = `repo-selector-${repoCounter}`;
  const repositoryPath = `/repos/selector-${repoCounter}`;

  window.api = {
    loreInvoke: vi.fn(() => new Promise(() => {})),
    onLoreEvent: vi.fn(() => () => {}),
    onLoreInvokeEnd: vi.fn(() => () => {}),
    loreCancel: vi.fn(),
  } as unknown as typeof window.api;

  const store = configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: { local: true, remote: true, archived: false },
      },
      branches: {
        ...branchesInitialState,
        list: {
          [repositoryId]: {
            local: {
              "branch-main": branch("branch-main", "main"),
              "branch-release": branch("branch-release", "release/1.0"),
            },
            remote: {},
            isListingBranches: false,
            hasCompletedBranchList: true,
            ...entry,
          },
        },
      },
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
  });

  act(() => {
    store.dispatch(
      loreLoadRepository.fulfilled(
        {
          id: repositoryId,
          repositoryPath,
          repositoryName: "selector",
          statusRevision: {
            repository: repositoryId,
            branch: "branch-main",
            branchName: "main",
          },
          statusFiles: [],
          ignoredPaths: [],
        } as unknown as SliceRepository,
        "req",
        { path: repositoryPath }
      )
    );
  });

  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <BranchSelectorConnected selectedBranchId="branch-release" />
      </Provider>
    </I18nextProvider>,
    { container }
  );

  return { store, repositoryId, repositoryPath };
};

describe("BranchSelectorConnected with a cached branch list", () => {
  it("resolves the selected branch from the cached list while a refresh runs", () => {
    renderSelector({ isListingBranches: true });

    expect(screen.getByDisplayValue("release/1.0")).toBeTruthy();
  });

  it("withholds the list while the first list for the repository loads", () => {
    renderSelector({ isListingBranches: true, hasCompletedBranchList: false });

    expect(screen.queryByDisplayValue("release/1.0")).toBeNull();
  });

  it("withholds the partial list an aborted first fetch left behind", async () => {
    const { store, repositoryId, repositoryPath } = renderSelector({
      local: {},
      hasCompletedBranchList: undefined,
    });
    // The selector's own mount fetch; its requestId is the stream's commandId.
    const [commandId] = Object.keys(
      store.getState().branches.list[repositoryId]
        .pendingBranchListCommandIds ?? {}
    );
    const metadata = { repositoryId };

    await act(async () => {
      store.dispatch(
        loreBranchListBegin({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_BEGIN,
            data: { location: LoreBranchLocation.LOCAL },
          },
        } as unknown as Parameters<typeof loreBranchListBegin>[0])
      );
      store.dispatch(
        loreBranchListEntries({
          commandId,
          metadata,
          events: [
            {
              tag: LoreEventTag.BRANCH_LIST_ENTRY,
              data: branch("branch-release", "release/1.0"),
            },
          ],
        } as unknown as Parameters<typeof loreBranchListEntries>[0])
      );
      // What a repository switch does; the cancelled stream never sends END.
      cancelReads(
        "branchList",
        (read) => read.repositoryPath === repositoryPath
      );
      // Entry batches notify subscribers a frame later; the rejection settles
      // after the queue's microtasks.
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(store.getState().branches.list[repositoryId]).toMatchObject({
      isListingBranches: false,
      local: { "branch-release": expect.anything() },
    });
    expect(
      store.getState().branches.list[repositoryId].hasCompletedBranchList
    ).toBeUndefined();
    expect(screen.queryByDisplayValue("release/1.0")).toBeNull();
  });
});

describe("BranchSelectorConnected menu placement", () => {
  it("portals the menu into #root so it is bounded above the console view", () => {
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    try {
      renderSelector({}, root);

      fireEvent.mouseDown(screen.getByRole("combobox"));

      expect(root.contains(screen.getByRole("listbox"))).toBe(true);
    } finally {
      root.remove();
    }
  });
});

const remoteBranch = {
  "branch-remote": {
    ...branch("branch-remote", "release/2.0"),
    location: LoreBranchLocation.REMOTE,
  },
};

const menuHeight = () =>
  (screen.getByRole("listbox").parentElement as HTMLElement).style.height;

describe("BranchSelectorConnected menu size", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sizes the menu to the rows that match the search", async () => {
    renderSelector({ remote: remoteBranch });
    const input = screen.getByRole("combobox");

    fireEvent.mouseDown(input);
    await waitFor(() => expect(menuHeight()).toMatch(/^calc\(4 \* /));

    fireEvent.change(input, { target: { value: "main" } });
    await waitFor(() => expect(menuHeight()).toMatch(/^calc\(1 \* /));
  });

  it("drops a search that EDS ended without reporting it", async () => {
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(450);
    renderSelector({ remote: remoteBranch });
    const input = screen.getByRole("combobox");

    fireEvent.mouseDown(input);
    fireEvent.change(input, { target: { value: "1.0" } });
    await waitFor(() => expect(menuHeight()).toMatch(/^calc\(1 \* /));

    fireEvent.click(screen.getByRole("option", { selected: true }));
    fireEvent.mouseDown(input);

    await waitFor(() => expect(menuHeight()).toMatch(/^calc\(4 \* /));
    expect(document.querySelector("mark")).toBeNull();
  });
});
