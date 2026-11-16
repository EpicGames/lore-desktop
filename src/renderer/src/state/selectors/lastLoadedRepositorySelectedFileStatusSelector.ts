// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";

export const lastLoadedRepositorySelectedFileStatusSelector = createSelector(
  [lastLoadedRepositorySelector, fileTreeSelectedPathSelector],
  (repository, path) => {
    const target = path.slice(1);
    const matches = repository?.statusFiles.filter((s) => s.path === target);
    if (!matches?.length) return undefined;
    // A path can have a conflict entry and an untracked entry; prefer the
    // conflict one so the conflict view + variant loading kick in.
    return matches.find((s) => s.flagConflict) ?? matches[0];
  }
);
