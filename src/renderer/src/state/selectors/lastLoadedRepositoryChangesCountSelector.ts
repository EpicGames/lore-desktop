// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

export const lastLoadedRepositoryChangesCountSelector = createSelector(
  [lastLoadedRepositorySelector],
  (repository) => {
    if (!repository) return 0;

    return repository.statusFiles.filter((file) => !file.flagConflict).length;
  }
);
