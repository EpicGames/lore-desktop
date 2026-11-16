// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import type { RootState } from "../store";

// True when the repo has no real remote (local-only). Lore commands that
// acquire the remote pass loreGlobalArgs.offline for these; see redux.md.
export const repositoryIsLocalOnlySelector = createSelector(
  [
    (state: RootState) => state.repositories.list,
    (_state: RootState, repositoryPath: string) => repositoryPath,
  ],
  (list, repositoryPath): boolean =>
    list[hashRepositoryPath(repositoryPath)]?.isLocalOnly === true
);
