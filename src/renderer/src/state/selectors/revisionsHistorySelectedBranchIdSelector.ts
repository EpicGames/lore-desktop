// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelectedBranchSelector } from "./lastLoadedRepositorySelectedBranchSelector";

import type { RootState } from "../store";

export const revisionsHistorySelectedBranchIdSelector = createSelector(
  [
    (state: RootState) => state.revisions.selectedRevisionsBranchId,
    lastLoadedRepositorySelectedBranchSelector,
    (state: RootState) => state.branches.selectedBranchId,
  ],
  (selectedRevisionsBranchId, currentBranch, branchesSelectedBranchId) => {
    // A branch picked in the revisions dropdown sticks until the user switches
    // branch via the top dropdown — loreBranchSwitch resets this override so the
    // list follows the new branch.
    if (selectedRevisionsBranchId) {
      return selectedRevisionsBranchId;
    }

    // Follow the current branch. currentBranch has no id until loreBranchList
    // loads, so fall back to branches.selectedBranchId (from statusRevision.branch)
    // — resolves the default branch immediately instead of the "-" placeholder.
    return currentBranch?.id ?? branchesSelectedBranchId ?? null;
  }
);
