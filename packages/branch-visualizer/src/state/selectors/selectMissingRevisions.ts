// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { selectAllBranchRevisionsLoaded } from "./selectAllBranchRevisionsLoaded";
import { selectRevisionsById } from "./selectRevisions";
import { isEmptyOrZeros } from "../../utils/isEmptyOrZeros";

import type { RootState } from "../store";

// Iterates `parentResolutionRevisions` too so the walk recurses through hosts'
// personal merge bridges. Termination is bounded by
// `parentRevisionsLoading` dedup and the finite revision set.
export const selectMissingRevisions = createSelector(
  [
    selectAllBranchRevisionsLoaded,
    selectRevisionsById,
    (state: RootState) => state.revisionsSlice.parentResolutionRevisions,
    (state: RootState) => state.revisionsSlice.parentRevisionsLoading,
  ],
  (
    allRevisionsLoaded,
    revisionsById,
    parentResolutionRevisions,
    loadingState
  ) => {
    if (!allRevisionsLoaded) {
      return {};
    }
    const missingRevisionsMap: { [id: string]: string } = {};
    const allKnown: typeof revisionsById = {
      ...revisionsById,
      ...parentResolutionRevisions,
    };
    for (const revision of Object.values(allKnown)) {
      const parentFromAnotherBranchId = revision.parent[1];
      if (
        !isEmptyOrZeros(parentFromAnotherBranchId) &&
        !allKnown[parentFromAnotherBranchId] &&
        !missingRevisionsMap[parentFromAnotherBranchId] &&
        !loadingState[parentFromAnotherBranchId]
      ) {
        missingRevisionsMap[parentFromAnotherBranchId] = revision.revision;
      }
    }
    return missingRevisionsMap;
  }
);
