// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lastLoadedRepositoryIdSelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

// Keyed lookup in the raw branch maps: O(1), unlike the merged+sorted list
// selectors, which are O(branches log branches) and wait for the full listing.
export const branchNameByIdSelector = (
  state: RootState,
  branchId: string | undefined
): string | undefined => {
  if (!branchId) return undefined;
  const repositoryId = lastLoadedRepositoryIdSelector(state);
  const repoBranches = repositoryId
    ? state.branches.list[repositoryId]
    : undefined;
  return (
    repoBranches?.local?.[branchId]?.name ??
    repoBranches?.remote?.[branchId]?.name
  );
};
