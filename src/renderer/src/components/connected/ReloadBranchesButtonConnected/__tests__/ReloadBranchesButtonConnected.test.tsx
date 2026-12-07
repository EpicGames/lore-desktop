// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreBranchList } from "@renderer/state/actions/loreBranchList";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";

import { ReloadBranchesButtonConnected } from "../ReloadBranchesButtonConnected";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const REPO_ID = "repo-reload";
const REPO_PATH = "/repos/reload";

const status = (listing: boolean) => ({
  listing,
  completedOnce: true,
  error: null,
  listedAt: null,
});

const renderButton = (listing: { local: boolean; remote?: boolean }) => {
  const pendings: { location?: string; force?: boolean }[] = [];
  const store = configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
    },
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: { local: true, remote: true, archived: false },
      },
      branches: {
        ...branchesInitialState,
        list: {
          [REPO_ID]: {
            local: {},
            remote: {},
            isListingBranches: listing.local,
            hasCompletedBranchList: true,
            listStatus: {
              local: status(listing.local),
              remote: status(listing.remote ?? false),
            },
          },
        },
      },
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }).concat(() => (next) => (action) => {
        if (loreBranchList.pending.match(action)) {
          pendings.push(action.meta.arg);
        }
        return next(action);
      }),
  });

  act(() => {
    store.dispatch(
      loreLoadRepository.fulfilled(
        {
          id: REPO_ID,
          repositoryPath: REPO_PATH,
          repositoryName: "reload",
          statusRevision: { repository: REPO_ID, branch: "b", branchName: "b" },
          statusFiles: [],
          ignoredPaths: [],
        } as unknown as SliceRepository,
        "req",
        { path: REPO_PATH }
      )
    );
  });

  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <ReloadBranchesButtonConnected />
      </Provider>
    </I18nextProvider>
  );

  const button = screen.getByRole("button", {
    name: i18n.t("branches.reloadButtonTooltip"),
  }) as HTMLButtonElement;
  return { button, pendings };
};

describe("ReloadBranchesButtonConnected", () => {
  it("is disabled while a branch list for the repository is being fetched", () => {
    expect(renderButton({ local: true }).button.disabled).toBe(true);
  });

  it("is enabled once no fetch is running", () => {
    expect(renderButton({ local: false }).button.disabled).toBe(false);
  });

  it("reload button is disabled only while local is listing", () => {
    expect(renderButton({ local: false, remote: true }).button.disabled).toBe(
      false
    );
  });

  it("reload forces local and remote", () => {
    const { button, pendings } = renderButton({ local: false });

    fireEvent.click(button);

    expect(pendings).toEqual([
      expect.objectContaining({ location: "local", force: true }),
      expect.objectContaining({ location: "remote", force: true }),
    ]);
  });

  it("reload forces local only while a remote listing is in flight", () => {
    const { button, pendings } = renderButton({ local: false, remote: true });

    fireEvent.click(button);

    expect(pendings).toEqual([
      expect.objectContaining({ location: "local", force: true }),
    ]);
  });
});
