// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { selectRevisionsById } from "./selectRevisions";

import type { RootState } from "../store";

// Not built on selectAllBranchRevisionsLoaded: it reads false with no branches,
// which is what a fresh repo reports until its first revision or branch.
export const selectHasNoRevisions = createSelector(
  [
    (state: RootState) => state.revisionsSlice.revisionsLoaded,
    (state: RootState) => state.revisionsSlice.branchListEndedLocations,
    (state: RootState) => state.revisionsSlice.remoteArchiveDetectionPending,
    selectRevisionsById,
  ],
  (
    revisionsLoaded,
    branchListEndedLocations,
    remoteArchiveDetectionPending,
    revisionsById
  ) => {
    if (!branchListEndedLocations.local || !branchListEndedLocations.remote) {
      return false;
    }
    if (Object.keys(remoteArchiveDetectionPending).length > 0) {
      return false;
    }
    if (Object.keys(revisionsById).length > 0) {
      return false;
    }
    return Object.values(revisionsLoaded).every((location) =>
      Object.values(location).every((isLoaded) => isLoaded)
    );
  }
);
