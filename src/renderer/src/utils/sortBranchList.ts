// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// Prefers the id: it survives a rename, and can't collide with an unrelated
// branch that happens to share the default's name. Falls back to the name
// when the id isn't known (see lastLoadedRepositoryDefaultBranchIdSelector).
export const isDefaultBranch = (
  branch: LoreBranchListEntryEventData,
  defaultBranchId: string | undefined,
  defaultBranchName: string
): boolean =>
  defaultBranchId
    ? branch.id === defaultBranchId
    : branch.name === defaultBranchName;

// sort by: default, current, the rest in order of creation (newest first)
export const sortBranchList = (
  list: LoreBranchListEntryEventData[],
  defaultBranchId: string | undefined,
  defaultBranchName: string,
  currentBranchName?: string
) => {
  return list.sort((a, b) => {
    const isADefault = isDefaultBranch(a, defaultBranchId, defaultBranchName);
    const isBDefault = isDefaultBranch(b, defaultBranchId, defaultBranchName);
    if (isADefault && !isBDefault) return -1;
    if (!isADefault && isBDefault) return 1;
    const isACurrent = a.name === currentBranchName;
    const isBCurrent = b.name === currentBranchName;
    if (!isADefault && !isBDefault) {
      if (isACurrent && !isBCurrent) return -1;
      if (!isACurrent && isBCurrent) return 1;
    }
    return b.created - a.created;
  });
};
