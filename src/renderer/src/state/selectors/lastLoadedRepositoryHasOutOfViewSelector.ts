// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The hidden-folders bar's own visibility (ref 25652): the folder-count
// selector stays 0 for a view excluding only
// files, which would leave no way to reach the toggle since the header's
// own copy of it was removed.
//
// Reads outOfViewPaths directly, not a flagged tree node (ref 25827
// follow-up): a sparse-deleted excluded folder has no tree node to flag,
// so the tree-walk version wrongly read as nothing excluded.

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositoryOutOfViewPathsSelector } from "./lastLoadedRepositorySelector";

export const lastLoadedRepositoryHasOutOfViewSelector = createSelector(
  [lastLoadedRepositoryOutOfViewPathsSelector],
  (outOfViewPaths) => outOfViewPaths.length > 0
);
