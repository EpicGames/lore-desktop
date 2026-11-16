// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const combineBranchListsById = (
  listA: LoreBranchListEntryEventData[],
  listB: LoreBranchListEntryEventData[]
) => {
  const combinedMap: Record<string, LoreBranchListEntryEventData> = {};
  listA.forEach((branchA) => {
    combinedMap[branchA.id] = { ...branchA };
  });
  listB.forEach((branchB) => {
    const id = branchB.id;
    const existingItem = combinedMap[id];
    if (!existingItem) {
      combinedMap[id] = { ...branchB };
    }
  });
  return Object.values(combinedMap);
};
