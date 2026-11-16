// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "./isPersonal";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { IResolvedUser } from "../state/slices/usersSlice";

// Unresolved creators are cached in usersSlice too, so absence means still in flight.
export const isCreatorPending = (
  branch: IBranchListEntry | undefined,
  users: { [userId: string]: IResolvedUser }
): boolean => {
  if (!branch || !isPersonal(branch)) {
    return false;
  }
  return !users[branch.creator];
};
