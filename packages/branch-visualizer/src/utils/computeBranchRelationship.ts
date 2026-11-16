// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared by branch and node clicks so the two cannot drift. "Tracked" is the
// effective synced branch (e.g. a personal branch's ancestor) when that is not
// the current branch.
export function computeBranchRelationship(
  branchId: string,
  currentBranchId: string | null,
  trackedBranchId: string | null
): { isCurrentBranch: boolean; isTrackedBranch: boolean } {
  const isCurrentBranch = currentBranchId === branchId;
  return {
    isCurrentBranch,
    isTrackedBranch: !isCurrentBranch && trackedBranchId === branchId,
  };
}
