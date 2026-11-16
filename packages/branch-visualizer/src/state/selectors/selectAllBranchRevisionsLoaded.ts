// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

export const selectAllBranchRevisionsLoaded = createSelector(
  [
    (state: RootState) => state.revisionsSlice.revisionsLoaded,
    (state: RootState) => state.revisionsSlice.branchListEndedLocations,
    (state: RootState) => state.revisionsSlice.remoteArchiveDetectionPending,
  ],
  (
    revisionsLoaded,
    branchListEndedLocations,
    remoteArchiveDetectionPending
  ) => {
    // Gate closes the LOCAL_END → first REMOTE entry window where all known revisionsLoaded flags transiently flip true.
    if (!branchListEndedLocations.local || !branchListEndedLocations.remote) {
      return false;
    }
    // Block until Path 3 disambiguates local-only branches so remote-archived ones collapse before focus/render.
    if (Object.keys(remoteArchiveDetectionPending).length > 0) {
      return false;
    }
    const locations = Object.values(revisionsLoaded);
    const allBranchStates: boolean[] = [];
    for (const location of locations) {
      const branchStates = Object.values(location);
      allBranchStates.push(...branchStates);
    }
    const hasBranches = allBranchStates.length > 0;
    const allLoaded = allBranchStates.every((isLoaded) => isLoaded === true);

    return hasBranches && allLoaded;
  }
);
