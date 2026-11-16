// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { selectAllBranchRevisionsLoaded } from "./selectAllBranchRevisionsLoaded";
import { selectCurrentBranchId } from "./selectBranches";

import type { RootState } from "../store";

// Reveal gate: the graph is useful once the CURRENT branch's revisions are in,
// the remaining ~350 branches stream in behind a non-blocking pill. Keeps both
// of selectAllBranchRevisionsLoaded's gates — the branch list must have ended
// (otherwise known flags transiently all read true) and Path 3 must collapse
// remote-archived lanes before anything renders or focuses.
export const selectCurrentBranchRevisionsLoaded = createSelector(
  [
    (state: RootState) => state.revisionsSlice.revisionsLoaded,
    (state: RootState) => state.revisionsSlice.branchListEndedLocations,
    (state: RootState) => state.revisionsSlice.remoteArchiveDetectionPending,
    selectCurrentBranchId,
    selectAllBranchRevisionsLoaded,
  ],
  (
    revisionsLoaded,
    branchListEndedLocations,
    remoteArchiveDetectionPending,
    currentBranchId,
    allBranchRevisionsLoaded
  ) => {
    if (!branchListEndedLocations.local || !branchListEndedLocations.remote) {
      return false;
    }
    if (Object.keys(remoteArchiveDetectionPending).length > 0) {
      return false;
    }
    if (!currentBranchId) return allBranchRevisionsLoaded;

    // Branch ids are user-controlled; the boolean check also rejects inherited
    // prototype members (a branch named `toString`).
    const currentStates = Object.values(revisionsLoaded)
      .map((location) => location[currentBranchId])
      .filter((isLoaded) => typeof isLoaded === "boolean");

    // The current branch can exist in local and/or remote — every location that
    // tracks it must be loaded.
    if (currentStates.length === 0) return allBranchRevisionsLoaded;
    return currentStates.every((isLoaded) => isLoaded);
  }
);
