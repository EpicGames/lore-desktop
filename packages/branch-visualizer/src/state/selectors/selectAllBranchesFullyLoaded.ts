// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { createSelector } from "@reduxjs/toolkit";

import { selectRevealedArchivedBranchIds } from "./selectRevealedArchivedBranchIds";
import { isCopyComplete } from "../../utils/branchCopyWalk";
import { pendingHiddenArchivedParentWalks } from "../../utils/hiddenArchivedParentWalks";
import { isEmptyArchivedBranch } from "../../utils/isEmptyArchivedBranch";

import type { RootState } from "../store";

export const selectAllBranchesFullyLoaded = createSelector(
  [
    (state: RootState) => state.revisionsSlice.list,
    (state: RootState) => state.branchesSlice.list,
    (state: RootState) => state.branchesSlice.archivedBranches,
    selectRevealedArchivedBranchIds,
    (state: RootState) => state.branchesSlice.hiddenArchivedParents,
    (state: RootState) => state.revisionsSlice.parentResolutionRevisions,
  ],
  (
    revisions,
    branchList,
    archivedBranches,
    revealedArchivedBranchIds,
    hiddenArchivedParents,
    parentResolutionRevisions
  ) => {
    if (branchList.local.length === 0 && branchList.remote.length === 0) {
      return false;
    }
    for (const copy of branchList.local) {
      if (!isCopyComplete(revisions, LoreBranchLocation.LOCAL, copy)) {
        return false;
      }
    }
    for (const copy of branchList.remote) {
      if (!isCopyComplete(revisions, LoreBranchLocation.REMOTE, copy)) {
        return false;
      }
    }
    for (const id of revealedArchivedBranchIds) {
      const copy = archivedBranches[id];
      if (!copy || isEmptyArchivedBranch(copy)) continue;
      if (!isCopyComplete(revisions, LoreBranchLocation.REMOTE, copy)) {
        return false;
      }
    }
    return (
      pendingHiddenArchivedParentWalks({
        hiddenArchivedParents,
        archivedBranches,
        revealedArchivedBranchIds,
        revisions,
        parentResolutionRevisions,
      }).length === 0
    );
  }
);
