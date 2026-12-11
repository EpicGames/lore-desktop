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
const branchPointCreatorSelector = (state: RootState) => {
  const repositoryId = lastLoadedRepositorySelector(state)?.id;
  const selectedBranchId = revisionsHistorySelectedBranchIdSelector(state);
  if (!repositoryId || !selectedBranchId) return undefined;

  const repoBranches = state.branches.list[repositoryId];
  return (
    repoBranches?.local?.[selectedBranchId] ??
    repoBranches?.remote?.[selectedBranchId]
  )?.creator;
};

const branchPointUsernameSelector = (state: RootState) => {
  const repositoryId = lastLoadedRepositorySelector(state)?.id;
  const creator = branchPointCreatorSelector(state);
  if (!repositoryId || !creator) return undefined;

  return state.users.list[repositoryId]?.[creator]?.name;
};

const noBranchPointUser: BranchPointUser = Object.freeze({});

export const revisionsHistoryBranchPointUserSelector = createSelector(
  [branchPointCreatorSelector, branchPointUsernameSelector],
  (userId, username): BranchPointUser =>
    userId ? { username, userId } : noBranchPointUser
);
