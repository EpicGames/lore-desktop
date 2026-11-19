// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { NoRevisionsMessage } from "./NoRevisionsMessage";
import { loreBranchListEnd } from "../state/actions/branchList";
import { loreBranchListEntry } from "../state/slices/branchesSlice";
import { setLanguage } from "../state/slices/languageSlice";
import {
  loreRevisionHistoryEntry,
  revisionsForBranchLoaded,
} from "../state/slices/revisionsSlice";
import { rootReducer } from "../state/store";

import type { IRevisionMetadata } from "../state/actions/revisionHistory";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";

// @epicgames/eds-react's raw .css imports don't resolve in vitest.
vi.mock("@epicgames/eds-react", async () => ({
  ...(await import("../utils/edsThemeVarsMock")),
  Text: ({
    children,
    variant: _variant,
    ...rest
  }: React.PropsWithChildren<{ variant?: string }>) => (
    <span {...rest}>{children}</span>
  ),
}));

const mainBranch: LoreBranchListEntryEventData = {
  location: LoreBranchLocation.LOCAL,
  id: "main",
  name: "main",
  category: "default",
  latest: "",
  stack: [],
  creator: "user-1",
  created: 1700000000,
  isCurrent: true,
  archived: false,
};

type TStore = ReturnType<typeof createStore>;

const createStore = () => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setLanguage({ language: "en", locale: "en" }));
  store.dispatch(loreBranchListEntry(mainBranch));
  store.dispatch(
    loreBranchListEnd({ location: LoreBranchLocation.LOCAL, count: 1 })
  );
  store.dispatch(
    loreBranchListEnd({ location: LoreBranchLocation.REMOTE, count: 0 })
  );
  return store;
};

const markMainLoaded = (store: TStore) =>
  store.dispatch(
    revisionsForBranchLoaded({
      location: LoreBranchLocation.LOCAL,
      branchId: "main",
    })
  );

const renderMessage = (store: TStore) =>
  render(
    <Provider store={store}>
      <NoRevisionsMessage />
    </Provider>
  );

describe("NoRevisionsMessage", () => {
  it("renders the empty-state message once every branch loaded with no revisions", () => {
    const store = createStore();
    markMainLoaded(store);

    const { getByTestId } = renderMessage(store);

    expect(getByTestId("no-revisions-message").textContent).toBe(
      "No revisions yet. Check-in your changes and create your first revision."
    );
  });

  it("renders the empty-state message for a repo with no branches", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLanguage({ language: "en", locale: "en" }));
    store.dispatch(
      loreBranchListEnd({ location: LoreBranchLocation.LOCAL, count: 0 })
    );
    store.dispatch(
      loreBranchListEnd({ location: LoreBranchLocation.REMOTE, count: 0 })
    );

    const { getByTestId } = renderMessage(store);

    expect(getByTestId("no-revisions-message")).toBeTruthy();
  });

  it("renders nothing while branches are still loading", () => {
    const store = createStore();

    const { queryByTestId } = renderMessage(store);

    expect(queryByTestId("no-revisions-message")).toBeNull();
  });

  it("renders nothing once a revision exists", () => {
    const store = createStore();
    store.dispatch(
      loreRevisionHistoryEntry({
        event: { revision: "rev-1" } as LoreRevisionHistoryEntryEventData,
        metadata: { branch: "main" } as IRevisionMetadata,
        location: LoreBranchLocation.LOCAL,
      })
    );
    markMainLoaded(store);

    const { queryByTestId } = renderMessage(store);

    expect(queryByTestId("no-revisions-message")).toBeNull();
  });
});
