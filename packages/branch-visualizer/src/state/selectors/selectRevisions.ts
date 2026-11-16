// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { combineRevisionsById } from "../../utils/combineRevisionListsById";

import type { IRevisionData } from "../slices/revisionsSlice";
import type { RootState } from "../store";

export const selectRevisionsById = createSelector(
  [(state: RootState) => state.revisionsSlice.list],
  (revisions) => {
    return combineRevisionsById(revisions);
  }
);

export const selectRevisions = createSelector(
  [selectRevisionsById],
  (revisionsById) => {
    const revisionsList: IRevisionData[] = Object.values(revisionsById);

    revisionsList.sort((r1, r2) => {
      if (r1.metadata?.timestamp && r2.metadata?.timestamp) {
        return r1.metadata.timestamp - r2.metadata.timestamp;
      }
      return 0;
    });

    return revisionsList;
  }
);
