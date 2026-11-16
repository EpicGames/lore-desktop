// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";
import { revisionsHistorySelectedBranchIdSelector } from "./revisionsHistorySelectedBranchIdSelector";

import type { RootState } from "../store";

export interface BranchPointUser {
  username?: string;
  userId?: string;
}

// Creator of the selected revisions branch, for the "branched from" row. Reads
// the RAW branch list (local + remote) so personal branches are still found.
// username comes from the users map and may be undefined until resolved.
export const revisionsHistoryBranchPointUserSelector = createSelector(
  [
    lastLoadedRepositorySelector,
    (state: RootState) => state.branches.list,
    (state: RootState) => state.users.list,
    revisionsHistorySelectedBranchIdSelector,
  ],
  (repository, branchList, usersList, selectedBranchId): BranchPointUser => {
    if (!repository || !selectedBranchId) return {};

    const repoBranches = branchList[repository.id];
    const branch =
      repoBranches?.local?.[selectedBranchId] ??
      repoBranches?.remote?.[selectedBranchId];
    if (!branch?.creator) return {};

    const username = usersList[repository.id]?.[branch.creator]?.name;
    return { username, userId: branch.creator };
  }
);
