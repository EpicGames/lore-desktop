// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearFocusTarget,
  loreRevisionHistoryBatch,
  setFocusTarget,
  setPendingFocus,
} from "../slices/revisionsSlice";
import { createStoreWithIpcProvider } from "../store";

import type { IRevisionMetadata } from "../actions/revisionHistory";
import type { LoreRevisionHistoryEntryEventData } from "@lore-vcs/sdk/types/events";

const batchWith = (revision: string, branch: string) =>
  loreRevisionHistoryBatch({
    entries: [
      {
        event: {
          revision,
          revisionNumber: 1,
          parent: ["", ""],
        } as unknown as LoreRevisionHistoryEntryEventData,
        metadata: {
          branch,
          timestamp: 1000,
          "committed-by": "user-1",
        } as IRevisionMetadata,
        location: LoreBranchLocation.REMOTE,
      },
    ],
  });

describe("parked focus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const makeStore = () =>
    createStoreWithIpcProvider({ send: vi.fn(), on: vi.fn() });

  it("still resolves when its revision arrives and nothing focused since", () => {
    const store = makeStore();
    store.dispatch(setPendingFocus({ revisionId: "late", branchId: "b2" }));

    store.dispatch(batchWith("late", "b2"));

    expect(store.getState().revisionsSlice.focusTarget).toEqual({
      revisionId: "late",
      branchId: "b2",
    });
  });

  it("is superseded by a later direct focus, so its revision arriving does not move the focus back", () => {
    const store = makeStore();
    store.dispatch(setPendingFocus({ revisionId: "late", branchId: "b2" }));
    store.dispatch(setFocusTarget({ revisionId: "r3", branchId: "b3" }));
    store.dispatch(clearFocusTarget());

    store.dispatch(batchWith("late", "b2"));

    expect(store.getState().revisionsSlice.focusTarget).toBeNull();
    expect(store.getState().revisionsSlice.pendingFocus).toBeNull();
  });
});
