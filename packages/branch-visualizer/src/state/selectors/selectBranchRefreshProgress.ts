// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

// Progress for the incremental refresh burst: the denominator is frozen at the
// number of per-location fetches the platform events started, so the pill counts
// down the tips still in flight rather than the whole branch list.
export const selectBranchRefreshProgress = createSelector(
  [
    (state: RootState) => state.revisionsSlice.branchRefreshPending,
    (state: RootState) => state.revisionsSlice.branchRefreshTotal,
  ],
  (pending, total) => ({
    current: total - Object.keys(pending).length,
    total,
  })
);
