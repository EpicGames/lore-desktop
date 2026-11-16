// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositoryConflictFilesSelector } from "./lastLoadedRepositoryConflictFilesSelector";
import { selectLastLoadedRepositoryStatusFileIndexes } from "./lastLoadedRepositoryStatusFileIndexesSelector";

export const lastLoadedRepositoryConflictsCountSelector = createSelector(
  [
    lastLoadedRepositoryConflictFilesSelector,
    selectLastLoadedRepositoryStatusFileIndexes,
  ],
  (conflictFiles, lookups) => {
    if (!lookups) {
      return { unresolved: 0, total: 0 };
    }

    const total = conflictFiles.length;

    const unresolved = conflictFiles.filter((conflictFile) =>
      lookups.unresolvedConflictPathsSet.has(conflictFile.path)
    ).length;

    return { unresolved, total };
  }
);
