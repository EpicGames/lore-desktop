// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";
import { selectLastLoadedRepositoryStatusFileIndexes } from "./lastLoadedRepositoryStatusFileIndexesSelector";

export const lastLoadedRepositoryStagingCountSelector = createSelector(
  [lastLoadedRepositorySelector, selectLastLoadedRepositoryStatusFileIndexes],
  (repository, lookups) => {
    if (!repository || !lookups) {
      return { staged: 0, total: 0 };
    }

    const total = repository.statusFiles.length;

    const staged = repository.statusFiles.filter((status) => {
      if (lookups.stagedPathsSet.has(status.path)) {
        return true;
      }

      // Resolved conflicts count as staged
      if (status.flagConflict) {
        return lookups.resolvedConflictPathsSet.has(status.path);
      }

      return false;
    }).length;

    return { staged, total };
  }
);
