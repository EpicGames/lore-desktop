// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Virtualizer resolves scrollRef once on mount and never retries, so mounting
// it before the scroll container exists left it bound to nothing and the list
// permanently empty — revisions in the store, zero rows on screen. These tests
// pin both halves of the fix: the list waits for the container, and the ref
// already holds it by the time Virtualizer mounts.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import globalReducer from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import usersReducer from "@renderer/state/slices/usersSlice";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RefObject } from "react";

// Records what Virtualizer would have been given at mount.
const mounts: Array<{ scrollEl: HTMLElement | null }> = [];

vi.mock("virtua", () => ({
  Virtualizer: ({
    children,
    scrollRef,
  }: {
    children: React.ReactNode;
    scrollRef?: RefObject<HTMLDivElement | null>;
  }) => {
    mounts.push({ scrollEl: scrollRef?.current ?? null });
    return <>{children}</>;
  },
}));

vi.mock("@renderer/components/RevisionHistoryItem", () => ({
  RevisionHistoryItem: () => null,
}));

vi.mock("@renderer/state/actions/loreRevisionHistory", () => ({
  loreRevisionHistory: createAsyncThunk("lore/revisionHistory", () => {
    throw new Error("no api");
  }),
}));

const { RevisionsHistoryConnected } =
  await import("../RevisionsHistoryConnected");

const makeStore = () =>
  configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

beforeEach(() => {
  mounts.length = 0;
});

describe("RevisionsHistoryConnected scroll attachment", () => {
  it("does not mount the Virtualizer before the scroll container exists", () => {
    render(
      <Provider store={makeStore()}>
        <RevisionsHistoryConnected scrollElement={null} />
      </Provider>
    );

    // Mounting here would bind Virtualizer to nothing, with no retry.
    expect(mounts).toHaveLength(0);
  });

  it("hands Virtualizer a ref already holding the container", () => {
    const scrollElement = document.createElement("div");

    render(
      <Provider store={makeStore()}>
        <RevisionsHistoryConnected scrollElement={scrollElement} />
      </Provider>
    );

    expect(mounts.length).toBeGreaterThan(0);
    // Assigned during render, not in an effect: a child's effects run before
    // the parent's, so an effect would hand this over as null.
    expect(mounts[0].scrollEl).toBe(scrollElement);
  });
});
