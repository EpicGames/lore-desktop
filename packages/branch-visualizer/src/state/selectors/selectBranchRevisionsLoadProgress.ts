// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

// Total grows while the branch list streams; overlay visibility is owned by
// selectAllBranchRevisionsLoaded, so no end-of-list gating is needed here.
export const selectBranchRevisionsLoadProgress = createSelector(
  [(state: RootState) => state.revisionsSlice.revisionsLoaded],
  (revisionsLoaded) => {
    const allBranchStates: boolean[] = [];
    for (const location of Object.values(revisionsLoaded)) {
      allBranchStates.push(...Object.values(location));
    }

    return {
      current: allBranchStates.filter((isLoaded) => isLoaded).length,
      total: allBranchStates.length,
    };
  }
);
