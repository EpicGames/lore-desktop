// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// sort by: default, current, the rest in order of creation (newest first)
export const sortBranchList = (
  list: LoreBranchListEntryEventData[],
  defaultBranchName: string,
  currentBranchName?: string
) => {
  return list.sort((a, b) => {
    const isADefault = a.name === defaultBranchName;
    const isBDefault = b.name === defaultBranchName;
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
