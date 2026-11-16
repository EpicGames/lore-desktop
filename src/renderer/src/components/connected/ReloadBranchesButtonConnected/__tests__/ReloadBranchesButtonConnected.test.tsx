// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
} from "@renderer/state/slices/branchesSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import i18n from "@renderer/utils/i18n";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";

import { ReloadBranchesButtonConnected } from "../ReloadBranchesButtonConnected";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

const REPO_ID = "repo-reload";
const REPO_PATH = "/repos/reload";

const renderButton = (isListingBranches: boolean) => {
  const store = configureStore({
    reducer: {
      repositories: repositoriesReducer,
      branches: branchesReducer,
    },
    preloadedState: {
      branches: {
        ...branchesInitialState,
        list: {
          [REPO_ID]: {
            local: {},
            remote: {},
            isListingBranches,
            hasCompletedBranchList: true,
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

  return screen.getByRole("button", {
    name: i18n.t("branches.reloadButtonTooltip"),
  }) as HTMLButtonElement;
};

describe("ReloadBranchesButtonConnected", () => {
  it("is disabled while a branch list for the repository is being fetched", () => {
    expect(renderButton(true).disabled).toBe(true);
  });

  it("is enabled once no fetch is running", () => {
    expect(renderButton(false).disabled).toBe(false);
  });
});
