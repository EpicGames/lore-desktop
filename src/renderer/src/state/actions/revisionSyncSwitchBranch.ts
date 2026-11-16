// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../store";

// The branch loreRevisionSync switches to before syncing, or null when it
// syncs in place. Shared with the sync confirmation dialog so the dialog never
// announces a switch the sync won't make. Returns a name because branchSwitch
// matches by name, not id; an id the branch list can't name means no switch.
export function revisionSyncSwitchBranchName(
  state: RootState,
  repositoryId: string | undefined,
  branchId: string | undefined
): string | null {
  if (!branchId || !repositoryId) return null;
  const currentBranchId = state.branches.selectedBranchId;
  if (!currentBranchId || branchId === currentBranchId) return null;
  const repoBranches = state.branches.list[repositoryId];
  return (
    repoBranches?.local[branchId]?.name ??
    repoBranches?.remote[branchId]?.name ??
    null
  );
}

// True when the revision is on another branch that the switch can't reach.
// Syncing anyway would reset the current branch onto a revision from that
// other branch, so callers must refuse. No current branch yet means the
// comparison can't be made; that case keeps the old sync-in-place behaviour.
export function isRevisionSyncBranchUnreachable(
  state: RootState,
  repositoryId: string | undefined,
  branchId: string | undefined
): boolean {
  const currentBranchId = state.branches.selectedBranchId;
  if (!branchId || !currentBranchId || branchId === currentBranchId) {
    return false;
  }
  return revisionSyncSwitchBranchName(state, repositoryId, branchId) === null;
}
