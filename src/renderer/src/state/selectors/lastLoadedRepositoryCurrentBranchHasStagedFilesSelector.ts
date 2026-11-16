// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import {
  hasLastLoadedRepositorySelector,
  lastLoadedRepositoryStatusFilesSelector,
} from "./lastLoadedRepositorySelector";

export const lastLoadedRepositoryCurrentBranchHasStagedFilesSelector =
  createSelector(
    [hasLastLoadedRepositorySelector, lastLoadedRepositoryStatusFilesSelector],
    (hasRepository, statusFiles) => {
      if (!hasRepository) {
        return null;
      }

      return (statusFiles ?? []).some((file) => file.flagStaged);
    }
  );
