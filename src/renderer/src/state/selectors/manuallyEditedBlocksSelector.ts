// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

export const manuallyEditedBlocksSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.manuallyEditedBlocks,
    lastLoadedRepositorySelector,
    fileTreeSelectedPathSelector,
  ],
  (manualEdits, repository, filePath): Record<number, true> => {
    if (!repository || !filePath) return {};
    const repoEdits = manualEdits[repository.id];
    if (!repoEdits) return {};
    const key = filePath.startsWith("/") ? filePath.slice(1) : filePath;
    return repoEdits[key] ?? {};
  }
);
