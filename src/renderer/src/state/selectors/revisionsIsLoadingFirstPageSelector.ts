// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lastLoadedRepositoryIdSelector } from "./lastLoadedRepositorySelector";
import { revisionsHistorySelectedBranchIdSelector } from "./revisionsHistorySelectedBranchIdSelector";
import { firstPageReadKey } from "../slices/revisionsSlice";

import type { RootState } from "../store";

export const revisionsIsLoadingFirstPageSelector = (state: RootState) => {
  const repositoryId = lastLoadedRepositoryIdSelector(state);
  const branchId = revisionsHistorySelectedBranchIdSelector(state);
  if (!repositoryId || !branchId) return false;
  return (
    (state.revisions.pendingFirstPageReads[
      firstPageReadKey(repositoryId, branchId)
    ] ?? 0) > 0
  );
};
