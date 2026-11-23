// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

const selectRepositoriesList = (state: RootState) => state.repositories.list;

// Map of URC repo id → number of local clones with that id.
export const selectLocalCloneCountsByRepoId = createSelector(
  [selectRepositoriesList],
  (list) => {
    const counts: Record<string, number> = {};
    for (const repo of Object.values(list)) {
      // Missing clones don't count: the counter reflects what exists on disk.
      if (!repo || repo.isMissing) continue;
      counts[repo.id] = (counts[repo.id] ?? 0) + 1;
    }
    return counts;
  }
);
