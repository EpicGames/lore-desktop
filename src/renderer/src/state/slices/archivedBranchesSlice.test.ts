// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, { initialState } from "./archivedBranchesSlice";
import { loreBranchCreate } from "../actions/loreBranchCreate";
import { loreBranchListArchived } from "../actions/loreBranchListArchived";

import type { IArchivedBranchesState } from "./archivedBranchesSlice";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const repoId = "repo-1";

function makeEntry(
  overrides: Partial<LoreBranchListEntryEventData> = {}
): LoreBranchListEntryEventData {
  return {
    id: "branch-1",
    name: "old-feature",
    location: LoreBranchLocation.LOCAL,
    category: "feature",
    latest: "abc123",
    stack: [],
    creator: "user-hash",
    created: 1728900000000,
    isCurrent: false,
    archived: true,
    ...overrides,
  };
}

function fulfilledAction(
  repositoryId: string,
  entries: LoreBranchListEntryEventData[]
) {
  return {
    type: loreBranchListArchived.fulfilled.type,
    meta: { arg: { repositoryId, path: "/repo" } },
    payload: entries,
  };
}

describe("archivedBranchesSlice", () => {
  const test = sliceTester(reducer);

  it("stores archived entries keyed by repoId and branchId", () => {
    const entry = makeEntry();
    test(initialState, fulfilledAction(repoId, [entry]), {
      list: { [repoId]: { [entry.id]: entry } },
    });
  });

  it("deduplicates entries by branch id (last write wins)", () => {
    const entry1 = makeEntry({ name: "old-name" });
    const entry2 = makeEntry({ name: "updated-name" });

    const stateWithExisting: IArchivedBranchesState = {
      list: { [repoId]: { [entry1.id]: entry1 } },
    };

    test(stateWithExisting, fulfilledAction(repoId, [entry2]), {
      list: { [repoId]: { [entry2.id]: entry2 } },
    });
  });

  it("stores entries for multiple repositories independently", () => {
    const entry1 = makeEntry({ id: "b1" });
    const entry2 = makeEntry({ id: "b2" });

    const stateWithRepo1: IArchivedBranchesState = {
      list: { [repoId]: { [entry1.id]: entry1 } },
    };

    test(stateWithRepo1, fulfilledAction("repo-2", [entry2]), {
      list: {
        [repoId]: { [entry1.id]: entry1 },
        "repo-2": { [entry2.id]: entry2 },
      },
    });
  });

  it("accumulates entries across multiple fetches for the same repo", () => {
    const entry1 = makeEntry({ id: "b1", name: "first" });
    const entry2 = makeEntry({ id: "b2", name: "second" });

    const stateAfterFirst: IArchivedBranchesState = {
      list: { [repoId]: { [entry1.id]: entry1 } },
    };

    test(stateAfterFirst, fulfilledAction(repoId, [entry2]), {
      list: {
        [repoId]: {
          [entry1.id]: entry1,
          [entry2.id]: entry2,
        },
      },
    });
  });

  it("does NOT touch branchesSlice live list (isolated state tree)", () => {
    // The archivedBranchesSlice reducer only writes to its own `list` key.
    // Verify the output shape has no `local`, `remote`, or
    // `isListingBranches` keys that would indicate cross-contamination.
    const entry = makeEntry();
    const next = reducer(initialState, fulfilledAction(repoId, [entry]));

    expect(next).toEqual({ list: { [repoId]: { [entry.id]: entry } } });
    expect(next).not.toHaveProperty("local");
    expect(next).not.toHaveProperty("remote");
    expect(next).not.toHaveProperty("isListingBranches");
  });

  it("handles empty payload gracefully", () => {
    test(initialState, fulfilledAction(repoId, []), {
      list: { [repoId]: {} },
    });
  });

  describe("on loreBranchCreate.fulfilled", () => {
    function createFulfilled(id?: string) {
      return {
        type: loreBranchCreate.fulfilled.type,
        meta: {
          arg: {
            repositoryId: repoId,
            repositoryPath: "/repo",
            branch: "old-feature",
            id,
          },
        },
      };
    }

    it("drops the tombstone of a restored branch", () => {
      const restored = makeEntry({ id: "b1" });
      const other = makeEntry({ id: "b2" });

      test(
        { list: { [repoId]: { b1: restored, b2: other } } },
        createFulfilled("b1"),
        { list: { [repoId]: { b2: other } } }
      );
    });

    it("leaves tombstones alone on a plain create", () => {
      const entry = makeEntry();
      const state: IArchivedBranchesState = {
        list: { [repoId]: { [entry.id]: entry } },
      };

      test(state, createFulfilled(), state);
    });
  });
});
