// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Only saved state trims a branch's parent chain; the live slice and what
// plugins read through repository.branches must keep all of it.

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { repository } from "@renderer/plugins/domains/repository";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import { describe, expect, it } from "vitest";

import { loreBranchList } from "../actions/loreBranchList";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import archivedBranchesReducer from "../slices/archivedBranchesSlice";
import branchesReducer, {
  loreBranchListEntries,
} from "../slices/branchesSlice";
import repositoriesReducer from "../slices/repositoriesSlice";
import revisionsReducer from "../slices/revisionsSlice";
import usersReducer from "../slices/usersSlice";

import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";

const REPO_ID = "repo-1";
const REPO_PATH = "/tmp/repo-1";

const CHAIN = [
  { branch: "parent-id", revision: "rev-1" },
  { branch: "grandparent-id", revision: "rev-2" },
  { branch: "main-id", revision: "rev-3" },
];

const entry = (location: LoreBranchLocation): LoreBranchListEntryEventData => ({
  id: "b1",
  name: "feature/x",
  location,
  category: "feature",
  latest: "rev-latest",
  stack: CHAIN,
  creator: "user-hash",
  created: 1_728_900_000_000,
  isCurrent: false,
});

function makeStore() {
  return configureStore({
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: { local: true, remote: true, archived: false },
      },
    } as never,
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
      revisions: revisionsReducer,
      users: usersReducer,
      archivedBranches: archivedBranchesReducer,
    },
    middleware: (gdm) => gdm({ serializableCheck: false }),
    enhancers: (gde) => gde({ autoBatch: false }),
  });
}

describe("branch stack in memory", () => {
  it("f26626-2: a live listing keeps the full parent chain in the slice and in repository.branches", () => {
    const store = makeStore();
    store.dispatch(
      loreLoadRepository.fulfilled(
        {
          id: REPO_ID,
          repositoryPath: REPO_PATH,
          repositoryName: "repo-1",
          orgName: null,
          serverUrl: null,
          statusRevision: { branch: "", revision: "abc123" },
          statusFiles: [],
        } as unknown as Parameters<typeof loreLoadRepository.fulfilled>[0],
        "req-load",
        { path: REPO_PATH } as unknown as Parameters<
          typeof loreLoadRepository.fulfilled
        >[2]
      )
    );

    store.dispatch(
      loreBranchListEntries({
        commandId: "cmd-1",
        metadata: { repositoryId: REPO_ID },
        events: [LoreBranchLocation.LOCAL, LoreBranchLocation.REMOTE].map(
          (location) =>
            ({
              tag: LoreEventTag.BRANCH_LIST_ENTRY,
              tagName: "branchListEntry",
              userContext: 0,
              data: entry(location),
            }) as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY]
        ),
      })
    );
    for (const location of ["local", "remote"] as const) {
      store.dispatch(
        loreBranchList.fulfilled(undefined, `req-list-${location}`, {
          path: REPO_PATH,
          repositoryId: REPO_ID,
          location,
        })
      );
    }

    const state = store.getState();
    expect(state.branches.list[REPO_ID].local.b1.stack).toEqual(CHAIN);
    expect(state.branches.list[REPO_ID].remote.b1.stack).toEqual(CHAIN);

    const read = repository.data["repository.branches"];
    const branches =
      typeof read === "function" ? read(state) : read.select(state);
    expect(branches).toBeDefined();
    expect(branches!.length).toBeGreaterThanOrEqual(1);
    for (const branch of branches!) expect(branch.stack).toEqual(CHAIN);
  });
});
