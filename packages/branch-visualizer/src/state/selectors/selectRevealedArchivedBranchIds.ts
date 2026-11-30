// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

export const selectRevealedArchivedBranchIds = createSelector(
  [
    (state: RootState) => state.branchesSlice.revealedArchivedBranchIds,
    (state: RootState) => state.branchesSlice.archivedBranches,
    (state: RootState) => state.branchesSlice.viewedBranchId,
  ],
  (revealed, archivedBranches, viewedBranchId): string[] =>
    viewedBranchId !== null &&
    Object.prototype.hasOwnProperty.call(archivedBranches, viewedBranchId) &&
    !revealed.includes(viewedBranchId)
      ? [...revealed, viewedBranchId]
      : revealed
);
