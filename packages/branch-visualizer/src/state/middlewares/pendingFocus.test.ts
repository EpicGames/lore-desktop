// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlatformEventTag } from "../../types/platformEvents";
import {
  focusRequestDropped,
  focusRequested,
  loreRevisionHistoryBatch,
  setSelection,
} from "../slices/revisionsSlice";
import { createStoreWithIpcProvider } from "../store";

import type { IpcCallbackPayload } from "../../types/types";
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

describe("focus request slot", () => {
  const makeStore = () =>
    createStoreWithIpcProvider({ send: vi.fn(), on: vi.fn() });

  it("keeps an unresolved request untouched when its revision arrives; the graph resolves it", () => {
    const store = makeStore();
    store.dispatch(focusRequested({ branchId: "b2", revisionId: "late" }));

    store.dispatch(batchWith("late", "b2"));

    expect(store.getState().revisionsSlice.focusRequest).toEqual({
      seq: 1,
      branchId: "b2",
      revisionId: "late",
    });
  });

  it("is replaced whole by a later request, so the older one cannot come back", () => {
    const store = makeStore();
    store.dispatch(focusRequested({ branchId: "b2", revisionId: "late" }));
    store.dispatch(focusRequested({ branchId: "b3", revisionId: null }));
    store.dispatch(batchWith("late", "b2"));

    expect(store.getState().revisionsSlice.focusRequest).toEqual({
      seq: 2,
      branchId: "b3",
      revisionId: null,
    });
  });

  it("is cleared by a selection", () => {
    const store = makeStore();
    store.dispatch(focusRequested({ branchId: "b2", revisionId: "late" }));

    store.dispatch(setSelection({ branchId: "b3", revisionId: "r3" }));

    expect(store.getState().revisionsSlice.focusRequest).toBeNull();
  });
});

describe("throttled trailing focus", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const makeEmittingStore = () => {
    let emit: (payload: IpcCallbackPayload) => void = () => {};
    const store = createStoreWithIpcProvider({
      send: vi.fn(),
      on: (cb) => {
        emit = cb;
      },
    });
    const focus = (revisionId: string) =>
      emit({
        commandId: "focus",
        commandName: "platform:event",
        event: JSON.stringify({
          tagName: PlatformEventTag.FOCUS_REVISION,
          data: { branchId: "b1", revisionId },
        }),
      });
    return { store, focus };
  };

  it("a gesture drop cancels a queued trailing focus", () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(1000);
    const { store, focus } = makeEmittingStore();
    focus("r1");
    focus("r2");

    store.dispatch(focusRequestDropped());
    vi.advanceTimersByTime(300);

    expect(store.getState().revisionsSlice.focusRequest).toBeNull();
  });

  it("a seq-specific drop leaves the queued trailing focus alive", () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(1000);
    const { store, focus } = makeEmittingStore();
    focus("r1");
    focus("r2");
    const seq = store.getState().revisionsSlice.focusSeq;

    store.dispatch(focusRequestDropped(seq));
    vi.advanceTimersByTime(300);

    expect(store.getState().revisionsSlice.focusRequest).toMatchObject({
      revisionId: "r2",
    });
  });
});
