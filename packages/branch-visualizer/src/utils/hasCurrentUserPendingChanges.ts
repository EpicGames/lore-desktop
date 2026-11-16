// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "./isPersonal";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { ICurrentUser } from "../state/selectors/selectUsers";

export const hasCurrentUserPendingChanges = (
  targetBranchId: string,
  branches: IBranchListEntry[],
  currentUser: ICurrentUser | null
): boolean => {
  if (!currentUser) return false;
  return branches.some(
    (b) =>
      isPersonal(b) &&
      b.creator === currentUser.id &&
      b.stack[0]?.branch === targetBranchId
  );
};
