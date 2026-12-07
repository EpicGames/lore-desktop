// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import globalReducer from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BranchSwitcherConnected } from "../BranchSwitcherConnected";
import { stubVirtuaLayout } from "./stubVirtuaLayout";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { IInitialStateType } from "@renderer/state/slices/branchesSlice";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const loadingLabel = i18n.t("branches.selector.loading");
const searchLabel = i18n.t("branches.selector.placeholder");

let repoCounter = 0;

// The trigger button also shows the current branch's name.
const optionsWithText = (text: string | RegExp) =>
  screen.queryAllByText(text).filter((el) => !el.closest("button"));

// The current branch's row is the one carrying the check icon.
const currentOptionName = () =>
  optionsWithText(/.+/).find(
    (el) => el.previousElementSibling?.tagName.toLowerCase() === "svg"
  )?.textContent;

const branch = (
  id: string,
  name: string,
  location = LoreBranchLocation.LOCAL
): LoreBranchListEntryEventData =>
  ({
    id,
    name,
    location,
    category: "feature",
    latest: "rev-1",
    stack: [],
    creator: "user-hash",
    created: 1728900000000,
    isCurrent: false,
  }) as LoreBranchListEntryEventData;

const statusRead = (
  repositoryId: string,
  repositoryPath: string,
  branchId: string
) =>
  loreLoadRepository.fulfilled(
    {
      id: repositoryId,
      repositoryPath,
      repositoryName: "branch-switcher",
      statusRevision: {
        repository: repositoryId,
        branch: branchId,
        branchName: branchId,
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
    { path: repositoryPath }
  );

const setup = (
  entry: Partial<IInitialStateType["list"][string]> & {
    local: IInitialStateType["list"][string]["local"];
  }
) => {
  repoCounter += 1;
  const repositoryId = `repo-cached-${repoCounter}`;
  const repositoryPath = `/repos/cached-${repoCounter}`;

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
      branches: {
        ...branchesInitialState,
        list: {
          [repositoryId]: {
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
    store.dispatch(statusRead(repositoryId, repositoryPath, "branch-main"));
  });

  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <BranchSwitcherConnected />
      </Provider>
    </I18nextProvider>
  );
  act(() => {
    screen.getByRole("button").click();
  });

  return { store, repositoryId, repositoryPath };
};

stubVirtuaLayout({ viewportHeight: 340, rowHeight: 34 });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("BranchSwitcherConnected with a cached branch list", () => {
  it("keeps showing the cached branches while a refresh runs", () => {
    setup({
      local: {
        "branch-main": branch("branch-main", "main"),
        "branch-release": branch("branch-release", "release/1.0"),
      },
      isListingBranches: true,
    });

    expect(optionsWithText("release/1.0")).toHaveLength(1);
    expect(screen.queryByText(loadingLabel)).toBeNull();
  });

  it("shows the spinner while the first list for the repository loads", () => {
    setup({
      local: { "branch-main": branch("branch-main", "main") },
      isListingBranches: true,
      hasCompletedBranchList: undefined,
    });

    expect(screen.getByText(loadingLabel)).toBeTruthy();
    expect(optionsWithText("main")).toHaveLength(0);
  });

  it("filters on the debounced search value while the field echoes every keystroke", () => {
    setup({
      local: {
        "branch-main": branch("branch-main", "main"),
        "branch-release": branch("branch-release", "release/1.0"),
      },
    });

    const input = screen.getByLabelText(searchLabel) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "rel" } });

    expect(input.value).toBe("rel");
    expect(optionsWithText("main")).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(optionsWithText("main")).toHaveLength(0);
    expect(optionsWithText("release/1.0")).toHaveLength(1);
  });

  it("moves the current-branch mark when the current branch changes", () => {
    const { store, repositoryId, repositoryPath } = setup({
      local: {
        "branch-main": branch("branch-main", "main"),
        "branch-release": branch("branch-release", "release/1.0"),
      },
    });

    expect(currentOptionName()).toBe("main");

    act(() => {
      store.dispatch(
        statusRead(repositoryId, repositoryPath, "branch-release")
      );
    });

    expect(currentOptionName()).toBe("release/1.0");
  });

  it("renders only a window of a long list", () => {
    const local: IInitialStateType["list"][string]["local"] = {};
    for (let i = 0; i < 500; i++) {
      local[`branch-${i}`] = branch(`branch-${i}`, `branch/${i}`);
    }
    setup({ local });

    const rendered = optionsWithText(/^branch\/\d+$/).length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(500);
  });
});
