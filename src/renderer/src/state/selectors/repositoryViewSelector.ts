// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import type { RepositoryView } from "../slices/repositoryViewSlice";
import type { RootState } from "../store";

// undefined until a view has been applied this session — see
// repositoryViewSlice's doc comment. Takes the local repository path (not
// repositoryId, which is shared across clones) and hashes it internally,
// so callers index it the same way they already have the path on hand.
export const repositoryViewSelector = createSelector(
  [
    (state: RootState) => state.repositoryView.byRepositoryPath,
    (_state: RootState, repositoryPath: string | undefined) => repositoryPath,
  ],
  (byRepositoryPath, repositoryPath): RepositoryView | undefined =>
    repositoryPath
      ? byRepositoryPath[hashRepositoryPath(repositoryPath)]
      : undefined
);
