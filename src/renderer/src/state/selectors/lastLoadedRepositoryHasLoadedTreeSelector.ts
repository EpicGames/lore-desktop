// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Cheap "is there a root listing yet" check (ref 25827), deliberately not
// lastLoadedRepositoryFileTreeSelector: that selector decorates and
// recursively sorts the whole tree, too expensive to pull into a
// frequently-mounted component just to gate a one-shot recovery dispatch.

import { createSelector } from "@reduxjs/toolkit";

import {
  lastLoadedRepositoryRepositoryPathSelector,
  lastLoadedRepositoryStatusRevisionSelector,
} from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

export const lastLoadedRepositoryHasLoadedTreeSelector = createSelector(
  [
    lastLoadedRepositoryStatusRevisionSelector,
    lastLoadedRepositoryRepositoryPathSelector,
    (state: RootState) => state.filesTree.list,
  ],
  (statusRevision, repositoryPath, filesList) => {
    if (!statusRevision || !repositoryPath) return false;
    const nodes = filesList[statusRevision.revisionLocal];
    return !!nodes && nodes.length > 0;
  }
);
