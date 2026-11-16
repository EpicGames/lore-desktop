// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { findTrackedBranchForkRevision } from "../../utils/findTrackedBranchForkRevision";

import type { RootState } from "../store";

export const selectRewoundRevisionId = createSelector(
  [
    (state: RootState) => state.revisionsSlice.rewound,
    (state: RootState) => state.revisionsSlice.currentRevision,
    (state: RootState) => state.branchesSlice.currentBranchId,
    (state: RootState) => state.branchesSlice.list,
    (state: RootState) => state.branchesSlice.archivedBranches,
  ],
  (rewound, currentRevision, currentBranchId, list, archivedBranches) => {
    if (!rewound) return null;
    return (
      findTrackedBranchForkRevision(
        currentBranchId,
        (id) =>
          list.local.find((b) => b.id === id) ??
          list.remote.find((b) => b.id === id) ??
          archivedBranches[id]
      ) ?? currentRevision
    );
  }
);
