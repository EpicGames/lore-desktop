// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

// Memoized reactive current-revision selector. Returns the synced revision hash
// (NOT the branch tip) or null when no repository is loaded.
export const currentRevisionSelector = createSelector(
  lastLoadedRepositorySelector,
  (repo) => repo?.statusRevision?.revision ?? null
);
