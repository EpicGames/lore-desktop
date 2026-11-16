// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// Archived-branches selector: returns entries from archivedBranchesSlice for the
// active repo, deduped by id. The slice already keys by id so dedup is defensive.
export const archivedBranchesSelector = createSelector(
  [
    lastLoadedRepositorySelector,
    (state: RootState) => state.archivedBranches.list,
  ],
  (repo, archivedList): LoreBranchListEntryEventData[] => {
    if (!repo?.id) return [];
    const repoArchived = archivedList[repo.id];
    if (!repoArchived) return [];
    return Object.values(repoArchived);
  }
);
