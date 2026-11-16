// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { STABLE_EMPTY_OBJECT } from "@renderer/utils/stableReferences";
import { ConflictResolutionSide } from "@shared/conflicts";

import type { RootState } from "../store";

export const conflictResolutionSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.conflictResolutions,
    (_state: RootState, repositoryId: string) => repositoryId,
    (_state: RootState, _repositoryId: string, filePath: string) => filePath,
  ],
  (conflictResolutions, repositoryId, filePath) => {
    const repoResolutions = conflictResolutions[repositoryId];
    if (!repoResolutions) {
      return ConflictResolutionSide.INDETERMINATE;
    }
    return repoResolutions[filePath] ?? ConflictResolutionSide.INDETERMINATE;
  }
);

export const repositoryConflictResolutionsSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.conflictResolutions,
    (_state: RootState, repositoryId: string) => repositoryId,
  ],
  (conflictResolutions, repositoryId) => {
    return conflictResolutions[repositoryId] ?? STABLE_EMPTY_OBJECT;
  }
);
