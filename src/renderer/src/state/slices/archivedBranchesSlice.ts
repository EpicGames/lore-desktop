// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import { loreBranchCreate } from "../actions/loreBranchCreate";
import { loreBranchListArchived } from "../actions/loreBranchListArchived";
import { repositoryStateRemoved } from "../actions/repositoryState";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export interface IArchivedBranchesState {
  // Keyed by repositoryId → branchId → entry data.
  list: Record<string, Record<string, LoreBranchListEntryEventData>>;
}

export const initialState: IArchivedBranchesState = {
  list: {},
};

const archivedBranchesSlice = createSlice({
  name: "archivedBranches",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder.addCase(repositoryStateRemoved, (state, action) => {
      delete state.list[action.payload.repositoryId];
    });
    builder.addMatcher(
      loreBranchListArchived.fulfilled.match,
      (state, action) => {
        const { repositoryId } = action.meta.arg;
        const entries = action.payload;

        const repo: Record<string, LoreBranchListEntryEventData> =
          state.list[repositoryId] ?? Object.create(null);

        for (const entry of entries) {
          repo[entry.id] = entry;
        }

        state.list[repositoryId] = repo;
      }
    );
    // A create with an explicit id is a restore. The list fetch above only
    // merges, so the restored tombstone would otherwise linger.
    builder.addMatcher(loreBranchCreate.fulfilled.match, (state, action) => {
      const { repositoryId, id } = action.meta.arg;
      const repo = state.list[repositoryId];
      if (id && repo) delete repo[id];
    });
  },
});

export default archivedBranchesSlice.reducer;
