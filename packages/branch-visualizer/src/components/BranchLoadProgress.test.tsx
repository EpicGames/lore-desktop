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

import { BranchLoadProgress } from "./BranchLoadProgress";
import { loreBranchListEnd } from "../state/actions/branchList";
import { loreBranchListEntry } from "../state/slices/branchesSlice";
import { setLanguage } from "../state/slices/languageSlice";
import {
  branchRefreshStarted,
  parentFetchSettled,
  parentFetchStarted,
  revisionsForBranchLoaded,
} from "../state/slices/revisionsSlice";
import { rootReducer } from "../state/store";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// @epicgames/eds-react ships raw .css imports that vitest cannot resolve for an
// externalized dep; only Text and themeVars are needed here.
vi.mock("@epicgames/eds-react", () => ({
  themeVars: { color: { background: { elevated: { high: "#1a1a1a" } } } },
  Text: ({
    children,
    variant: _variant,
    ...rest
  }: React.PropsWithChildren<{ variant?: string }>) => (
    <span {...rest}>{children}</span>
  ),
}));

const branchEntry = (
  id: string,
  isCurrent: boolean
): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.LOCAL,
  id,
  name: id,
  category: "default",
  latest: `${id}-rev`,
  stack: [],
  creator: "user-1",
  created: 1700000000,
  isCurrent,
  archived: false,
});

type TStore = ReturnType<typeof createStore>;

const createStore = () => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setLanguage({ language: "en", locale: "en" }));
  return store;
};

// Two local branches with the list ended on both locations: the minimum state
// selectCurrentBranchRevisionsLoaded accepts as "revealed".
const streamBranchList = (store: TStore) => {
  store.dispatch(loreBranchListEntry(branchEntry("current", true)));
  store.dispatch(loreBranchListEntry(branchEntry("other", false)));
  store.dispatch(
    loreBranchListEnd({ location: LoreBranchLocation.LOCAL, count: 2 })
  );
  store.dispatch(
    loreBranchListEnd({ location: LoreBranchLocation.REMOTE, count: 0 })
  );
};

const markLoaded = (store: TStore, branchId: string) =>
  store.dispatch(
    revisionsForBranchLoaded({ location: LoreBranchLocation.LOCAL, branchId })
  );

const renderPill = (store: TStore) =>
  render(
    <Provider store={store}>
      <BranchLoadProgress />
    </Provider>
  );

describe("BranchLoadProgress", () => {
  it("renders nothing before the current branch is revealed", () => {
    const store = createStore();
    streamBranchList(store);

    const { queryByTestId } = renderPill(store);

    expect(queryByTestId("branch-load-progress")).toBeNull();
  });

  it("renders initial-load progress once revealed while branches remain", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");

    const { getByTestId } = renderPill(store);

    expect(getByTestId("branch-load-progress").textContent).toBe(
      "Loading branches 1 / 2"
    );
  });

  it("renders refresh progress while a branch refresh is pending", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    markLoaded(store, "other");
    store.dispatch(
      branchRefreshStarted({
        branchId: "other",
        location: LoreBranchLocation.LOCAL,
      })
    );

    const { getByTestId } = renderPill(store);

    expect(getByTestId("branch-load-progress").textContent).toBe(
      "Updating branches 0 / 1"
    );
  });

  it("renders nothing once every branch has landed", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    markLoaded(store, "other");

    const { queryByTestId } = renderPill(store);

    expect(queryByTestId("branch-load-progress")).toBeNull();
  });

  it("renders parent-backfill progress once the branch walks are quiet", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    markLoaded(store, "other");
    store.dispatch(parentFetchStarted({ commandId: "cmd-1" }));
    store.dispatch(parentFetchStarted({ commandId: "cmd-2" }));
    store.dispatch(parentFetchStarted({ commandId: "cmd-3" }));
    store.dispatch(parentFetchSettled({ commandId: "cmd-1" }));

    const { getByTestId } = renderPill(store);

    expect(getByTestId("branch-load-progress").textContent).toBe(
      "Resolving history… 1/3"
    );
  });

  it("renders nothing when no parent fetch is in flight", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    markLoaded(store, "other");
    store.dispatch(parentFetchStarted({ commandId: "cmd-1" }));
    store.dispatch(parentFetchSettled({ commandId: "cmd-1" }));

    const { queryByTestId } = renderPill(store);

    expect(queryByTestId("branch-load-progress")).toBeNull();
  });

  it("prefers the initial-load count over the parent tail", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    store.dispatch(parentFetchStarted({ commandId: "cmd-1" }));

    const { getByTestId } = renderPill(store);

    expect(getByTestId("branch-load-progress").textContent).toBe(
      "Loading branches 1 / 2"
    );
  });

  it("prefers the refresh count over the parent tail", () => {
    const store = createStore();
    streamBranchList(store);
    markLoaded(store, "current");
    markLoaded(store, "other");
    store.dispatch(
      branchRefreshStarted({
        branchId: "other",
        location: LoreBranchLocation.LOCAL,
      })
    );
    store.dispatch(parentFetchStarted({ commandId: "cmd-1" }));

    const { getByTestId } = renderPill(store);

    expect(getByTestId("branch-load-progress").textContent).toBe(
      "Updating branches 0 / 1"
    );
  });
});
