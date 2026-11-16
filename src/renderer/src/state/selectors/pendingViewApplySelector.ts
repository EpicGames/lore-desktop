// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { repositoryPathSelector } from "./lastLoadedRepositorySelector";

import type { PendingViewApply } from "../slices/pendingViewApplySlice";
import type { RootState } from "../store";

// Only surfaces a pending apply matching the repository currently loaded —
// path, not id (pendingViewApplySlice's doc comment).
export const pendingViewApplyForCurrentRepositorySelector = createSelector(
  [
    (state: RootState) => state.pendingViewApply.pending,
    repositoryPathSelector,
  ],
  (pending, repositoryPath): PendingViewApply | null =>
    pending && repositoryPath && pending.repositoryPath === repositoryPath
      ? pending
      : null
);
