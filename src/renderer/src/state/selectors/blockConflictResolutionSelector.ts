// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { BlockResolutions } from "@shared/conflicts";

export const blockConflictResolutionSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.blockConflictResolutions,
    lastLoadedRepositorySelector,
    fileTreeSelectedPathSelector,
  ],
  (blockConflictResolutions, repository, filePath): BlockResolutions | null => {
    if (!repository || !filePath) return null;
    const repoResolutions = blockConflictResolutions[repository.id];
    if (!repoResolutions) return null;
    // fileTreeSelectedPathSelector returns "/path" but dispatch stores "path"
    const key = filePath.startsWith("/") ? filePath.slice(1) : filePath;
    return repoResolutions[key]?.choices ?? null;
  }
);

export const blockConflictResolutionByPathSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.blockConflictResolutions,
    (_state: RootState, repositoryId: string) => repositoryId,
    (_state: RootState, _repositoryId: string, filePath: string) => filePath,
  ],
  (
    blockConflictResolutions,
    repositoryId,
    filePath
  ): BlockResolutions | null => {
    const repoResolutions = blockConflictResolutions[repositoryId];
    if (!repoResolutions) return null;
    return repoResolutions[filePath]?.choices ?? null;
  }
);

export const isFileBlockResolvedSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.blockConflictResolutions,
    (_state: RootState, repositoryId: string) => repositoryId,
    (_state: RootState, _repositoryId: string, filePath: string) => filePath,
  ],
  (blockConflictResolutions, repositoryId, filePath): boolean => {
    const repoResolutions = blockConflictResolutions[repositoryId];
    if (!repoResolutions) return false;
    const fileResolution = repoResolutions[filePath];
    if (!fileResolution) return false;
    return (
      Object.keys(fileResolution.choices).length >= fileResolution.totalBlocks
    );
  }
);
