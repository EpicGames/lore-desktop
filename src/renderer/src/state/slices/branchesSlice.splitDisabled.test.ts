// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it, vi } from "vitest";

import reducer, {
  initialState,
  loreBranchListBegin,
  loreBranchListEnd,
  loreBranchListEntries,
} from "./branchesSlice";
import {
  loreBranchList,
  loreBranchListStarted,
} from "../actions/loreBranchList";

import type { LoreEventTagLoreEventMap } from "@lore-vcs/sdk/types/events";
import type * as BranchListScope from "@renderer/utils/branchListScope";

vi.mock("@renderer/utils/branchListScope", async (importOriginal) => ({
  ...(await importOriginal<typeof BranchListScope>()),
  BRANCH_LIST_SPLIT_ENABLED: false,
}));

describe("branchesSlice with the branch list split disabled", () => {
  it("a local request folds events for both locations", () => {
    const pending = reducer(initialState, {
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: "r1", location: "local" }, requestId: "A" },
    });

    const state = reducer(
      pending,
      loreBranchListBegin({
        commandId: "A",
        metadata: { repositoryId: "r1" },
        event: {
          tag: LoreEventTag.BRANCH_LIST_BEGIN,
          tagName: "",
          userContext: 0,
          data: { location: LoreBranchLocation.REMOTE },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
      })
    );

    expect(state.list.r1.activeBranchListCommandIds?.remote).toBe("A");
  });

  it("the combined stream that started last owns both locations", () => {
    const event = <T extends LoreEventTag>(
      tag: T,
      location: LoreBranchLocation
    ) => ({ tag, tagName: "", userContext: 0, data: { location } }) as never;
    const entry = (
      commandId: string,
      id: string,
      location: LoreBranchLocation
    ) =>
      loreBranchListEntries({
        commandId,
        metadata: { repositoryId: "r1" },
        events: [
          {
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "",
            userContext: 0,
            data: { id, name: id, location },
          } as unknown as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
        ],
      });
    const metadata = { repositoryId: "r1" };
    const actions = [
      ...["A", "B"].map((requestId) => ({
        type: loreBranchList.pending.type,
        meta: { arg: { repositoryId: "r1", location: "local" }, requestId },
      })),
      loreBranchListStarted({ repositoryId: "r1", commandId: "A" }),
      loreBranchListStarted({ repositoryId: "r1", commandId: "B" }),
      ...["B", "A"].flatMap((commandId) =>
        [LoreBranchLocation.LOCAL, LoreBranchLocation.REMOTE].flatMap(
          (location) => [
            loreBranchListBegin({
              commandId,
              metadata,
              event: event(LoreEventTag.BRANCH_LIST_BEGIN, location),
            }),
            entry(commandId, `${commandId}-${location}`, location),
            loreBranchListEnd({
              commandId,
              metadata,
              event: event(LoreEventTag.BRANCH_LIST_END, location),
            }),
          ]
        )
      ),
    ];
    const state = actions.reduce(
      (s, a) => reducer(s, a as Parameters<typeof reducer>[1]),
      initialState
    );

    expect(state.list.r1.branchListCommandIds).toEqual({
      local: "B",
      remote: "B",
    });
    expect(Object.keys(state.list.r1.local)).toEqual([
      `B-${LoreBranchLocation.LOCAL}`,
    ]);
    expect(Object.keys(state.list.r1.remote)).toEqual([
      `B-${LoreBranchLocation.REMOTE}`,
    ]);
  });

  it("a remote request settling never sticks listing or marks remote loaded", () => {
    const pending = reducer(initialState, {
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: "r1", location: "remote" }, requestId: "R" },
    });
    expect(pending.list.r1.listStatus?.remote.listing).toBe(true);

    for (const type of [
      loreBranchList.fulfilled.type,
      loreBranchList.rejected.type,
    ]) {
      const state = reducer(pending, {
        type,
        error: { message: "boom" },
        meta: {
          arg: { repositoryId: "r1", location: "remote" },
          requestId: "R",
        },
      });

      expect(state.list.r1.listStatus?.remote.listing).toBe(false);
      expect(state.list.r1.listStatus?.remote.completedOnce).toBe(false);
      expect(state.list.r1.listStatus?.remote.error).toBeNull();
    }
  });
});
