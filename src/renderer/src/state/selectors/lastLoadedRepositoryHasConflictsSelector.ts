// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

export const lastLoadedRepositoryHasConflictsSelector = createSelector(
  [lastLoadedRepositorySelector],
  (repository) => {
    if (!repository) return false;
    return repository.statusFiles.some((file) => file.flagConflict);
  }
);
