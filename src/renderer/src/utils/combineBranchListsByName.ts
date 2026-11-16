// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { ILoreBranchExtended } from "@renderer/components/BranchListItem";
import type { ResolvedUsers } from "@renderer/state/slices/usersSlice";

// Authorless merge: local wins, remote grafts `remoteRevision`.
export type MergedBranch = LoreBranchListEntryEventData & {
  remoteRevision?: string;
};

export const mergeBranchListsById = (
  local: LoreBranchListEntryEventData[],
  remote: LoreBranchListEntryEventData[]
): MergedBranch[] => {
  const combinedMap: Record<string, MergedBranch> = Object.create(null);

  for (const entry of local) {
    combinedMap[entry.id] = { ...entry };
  }

  for (const entry of remote) {
    const existing = combinedMap[entry.id];
    if (existing) {
      existing.remoteRevision = entry.latest;
    } else {
      combinedMap[entry.id] = { ...entry };
    }
  }

  return Object.values(combinedMap);
};

export const combineBranchListsById = (
  listA: LoreBranchListEntryEventData[],
  listB: LoreBranchListEntryEventData[],
  users: ResolvedUsers
) => {
  const combinedMap: Record<string, ILoreBranchExtended> = {};

  listA.forEach((branchA) => {
    const creatorUsername = users[branchA.creator]?.name;
    combinedMap[branchA.id] = {
      ...branchA,
      "creator-username": creatorUsername,
    };
  });

  listB.forEach((branchB) => {
    const id = branchB.id;
    const existingItem = combinedMap[id];
    const creatorUsername = users[branchB.creator]?.name;

    if (existingItem) {
      existingItem.remoteRevision = branchB.latest;
    } else {
      combinedMap[id] = { ...branchB, "creator-username": creatorUsername };
    }
  });

  return Object.values(combinedMap);
};
