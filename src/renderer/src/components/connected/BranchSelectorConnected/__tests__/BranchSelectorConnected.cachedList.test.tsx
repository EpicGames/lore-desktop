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
import { sortBranchList } from "@renderer/utils/sortBranchList";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { stubVirtuaLayout } from "../../BranchSwitcherConnected/__tests__/stubVirtuaLayout";
import { BranchSelectorConnected } from "../BranchSelectorConnected";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { IInitialStateType } from "@renderer/state/slices/branchesSlice";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

vi.mock("@renderer/utils/sortBranchList", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    sortBranchList: vi.fn(actual.sortBranchList as typeof sortBranchList),
  };
});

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
  onBranchChange?: (branchId: string) => void,
  selectedBranchId = "branch-release"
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
        <BranchSelectorConnected
          selectedBranchId={selectedBranchId}
          onBranchChange={onBranchChange}
        />
      </Provider>
    </I18nextProvider>
  );

  return { store, repositoryId, repositoryPath };
};

describe("BranchSelectorConnected with a cached branch list", () => {
  it("resolves the selected branch from the cached list while a refresh runs", () => {
    renderSelector({ isListingBranches: true });

    expect(screen.getByRole("button", { name: /release\/1\.0/ })).toBeTruthy();
  });

  it("withholds the list while the first list for the repository loads", () => {
    renderSelector({ isListingBranches: true, hasCompletedBranchList: false });

    expect(screen.queryByRole("button", { name: /release\/1\.0/ })).toBeNull();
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
    expect(screen.queryByRole("button", { name: /release\/1\.0/ })).toBeNull();
  });
});

describe("BranchSelectorConnected sorting", () => {
  stubVirtuaLayout({ viewportHeight: 340, rowHeight: 34 });

  it("does not sort while closed as branches stream, and sorts once opened", () => {
    const { store, repositoryId } = renderSelector({});
    vi.mocked(sortBranchList).mockClear();

    act(() => {
      store.dispatch(
        loreBranchListEntries({
          commandId: "stream",
          metadata: { repositoryId },
          events: [
            {
              tag: LoreEventTag.BRANCH_LIST_ENTRY,
              data: branch("branch-extra", "feature/extra"),
            },
          ],
        } as unknown as Parameters<typeof loreBranchListEntries>[0])
      );
    });

    expect(sortBranchList).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /release\/1\.0/ }));

    expect(sortBranchList).toHaveBeenCalled();
  });
});

describe("BranchSelectorConnected picker", () => {
  stubVirtuaLayout({ viewportHeight: 340, rowHeight: 34 });

  it("keeps showing a selected remote branch name after Remote is turned off", () => {
    renderSelector(
      {
        remote: {
          "branch-remote": {
            ...branch("branch-remote", "origin/feature"),
            location: LoreBranchLocation.REMOTE,
          },
        },
      },
      undefined,
      "branch-remote"
    );

    expect(
      screen.getByRole("button", { name: /origin\/feature/ })
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remote" }));

    expect(
      screen.getByRole("button", { name: /origin\/feature/ })
    ).toBeTruthy();
  });

  it("selects a branch from the list and closes the picker", () => {
    const onBranchChange = vi.fn();
    renderSelector({}, onBranchChange);

    fireEvent.click(screen.getByRole("button", { name: /release\/1\.0/ }));
    fireEvent.click(screen.getByText("main"));

    expect(onBranchChange).toHaveBeenCalledWith("branch-main");
    expect(screen.queryByPlaceholderText("Search branches")).toBeNull();
  });

  it("navigates options with ArrowDown/ArrowUp from the search input and selects with Enter", () => {
    const onBranchChange = vi.fn();
    renderSelector({}, onBranchChange);

    fireEvent.click(screen.getByRole("button", { name: /release\/1\.0/ }));
    const listbox = screen.getByRole("listbox");
    expect(listbox).toBeTruthy();

    const search = screen.getByRole("combobox");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    const firstActiveId = search.getAttribute("aria-activedescendant");
    expect(firstActiveId).toBeTruthy();

    fireEvent.keyDown(search, { key: "ArrowDown" });
    const secondActiveId = search.getAttribute("aria-activedescendant");
    expect(secondActiveId).toBeTruthy();
    expect(secondActiveId).not.toBe(firstActiveId);

    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(search.getAttribute("aria-activedescendant")).toBe(firstActiveId);

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onBranchChange).toHaveBeenCalledWith("branch-main");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("flushes search before keyboard navigation so typing then ArrowDown + Enter selects the filtered match", () => {
    const onBranchChange = vi.fn();
    renderSelector({}, onBranchChange);

    fireEvent.click(screen.getByRole("button", { name: /release\/1\.0/ }));
    const search = screen.getByRole("combobox");
    fireEvent.change(search, { target: { value: "release" } });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(onBranchChange).toHaveBeenCalledWith("branch-release");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("selects the focused option with Enter", () => {
    const onBranchChange = vi.fn();
    renderSelector({}, onBranchChange);

    fireEvent.click(screen.getByRole("button", { name: /release\/1\.0/ }));
    fireEvent.keyDown(
      screen.getByText("main").closest("[role=option]") as HTMLElement,
      {
        key: "Enter",
      }
    );

    expect(onBranchChange).toHaveBeenCalledWith("branch-main");
  });

  it("windows a 5,000 branch list instead of rendering every row", () => {
    const local = Object.fromEntries(
      Array.from({ length: 5000 }, (_, i) => [
        `branch-${i}`,
        branch(`branch-${i}`, `feature/${i}`),
      ])
    );
    renderSelector({ local });

    fireEvent.click(screen.getByRole("button", { name: /^-$|feature/ }));

    const rendered = screen.getAllByText(/^feature\/\d+$/).length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(100);
  });
});
