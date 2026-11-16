// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

export const lastLoadedRepositoryConflictFilesSelector = createSelector(
  [lastLoadedRepositorySelector],
  (repository) => {
    return repository?.statusFiles.filter((file) => file.flagConflict) ?? [];
  }
);
