// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositoryIdSelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

// True when the repo has a file under active manual resolution: initConflictFile
// backed up its content (conflictOriginalContents) or marked it initialised with
// nothing to back up (conflictInitialized). Mirrors submitFlowSlice's `hasOriginal`
// prune guard. Gates the redirect off RepositoryConflictsPage so a mid-edit disk
// write that flips flagConflict to false doesn't kick the user out.
export const lastLoadedRepositoryHasActiveConflictResolutionSelector =
  createSelector(
    [
      lastLoadedRepositoryIdSelector,
      (state: RootState) => state.submitFlow.conflictOriginalContents,
      (state: RootState) => state.submitFlow.conflictInitialized,
    ],
    (repositoryId, originalContents, initialized) => {
      if (!repositoryId) return false;

      const originals = originalContents[repositoryId];
      const inits = initialized[repositoryId];

      const hasAnyOriginal =
        !!originals && Object.values(originals).some((v) => v !== undefined);
      const hasAnyInitialized =
        !!inits && Object.values(inits).some((v) => v !== undefined);

      return hasAnyOriginal || hasAnyInitialized;
    }
  );
