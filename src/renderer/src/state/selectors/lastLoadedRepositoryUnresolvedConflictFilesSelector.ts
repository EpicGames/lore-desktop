// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositoryConflictFilesSelector } from "./lastLoadedRepositoryConflictFilesSelector";
import { selectLastLoadedRepositoryStatusFileIndexes } from "./lastLoadedRepositoryStatusFileIndexesSelector";

export const lastLoadedRepositoryUnresolvedConflictFilesSelector =
  createSelector(
    [
      lastLoadedRepositoryConflictFilesSelector,
      selectLastLoadedRepositoryStatusFileIndexes,
    ],
    (conflictFiles, lookups) => {
      if (!lookups) return false;

      return conflictFiles.some((conflictFile) =>
        lookups.unresolvedConflictPathsSet.has(conflictFile.path)
      );
    }
  );
