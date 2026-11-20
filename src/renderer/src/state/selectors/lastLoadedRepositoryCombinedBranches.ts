// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import {
  combineBranchListsById,
  mergeBranchListsById,
} from "@renderer/utils/combineBranchListsByName";
import { sortBranchList } from "@renderer/utils/sortBranchList";
import { STABLE_EMPTY_OBJECT } from "@renderer/utils/stableReferences";

import {
  lastLoadedRepositoryBranchesSelector,
  noBranchEntries,
} from "./lastLoadedRepositoryBranchesSelectedFileSelector";
import { lastLoadedRepositorySelectedBranchNameSelector } from "./lastLoadedRepositorySelectedBranchSelector";
import {
  hasLastLoadedRepositorySelector,
  lastLoadedRepositoryBranchListLoadingGateSelector,
  lastLoadedRepositoryDefaultBranchIdSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositoryUsersSelector,
} from "./lastLoadedRepositorySelector";

// Authorless base: merge local+remote, filter personal, sort via sortBranchList.
// Backs `repository.branches` in the plugin bridge and any consumer that doesn't
// need creator-username enrichment.
export const lastLoadedRepositoryBaseBranchesSelector = createSelector(
  [
    hasLastLoadedRepositorySelector,
    lastLoadedRepositoryBranchesSelector,
    lastLoadedRepositoryDefaultBranchIdSelector,
    lastLoadedRepositoryDefaultBranchNameSelector,
    lastLoadedRepositorySelectedBranchNameSelector,
    lastLoadedRepositoryBranchListLoadingGateSelector,
  ],
  (
    hasRepository,
    branches,
    defaultBranchId,
    defaultBranchName,
    currentBranchName,
    isLoading
  ) => {
    if (!hasRepository || isLoading) {
      return noBranchEntries;
    }

    const merged = mergeBranchListsById(branches.local, branches.remote);

    // Personal branches are UEFN-internal implementation details created when a user
    // saves locally before checking in. They flood the list and disappear once the
    // user commits, so hide them here.
    const visibleBranches = merged.filter(
      (branch) => branch.category !== "personal"
    );

    return sortBranchList(
      visibleBranches,
      defaultBranchId,
      defaultBranchName,
      currentBranchName
    );
  }
);

const shallowEqualStrings = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

// Names only, in base order. Keeps its reference while the names are unchanged,
// so a streamed batch re-sending known branches or a resolved creator does not
// re-render pickers that show names alone.
export const lastLoadedRepositoryBranchNamesSelector = createSelector(
  [lastLoadedRepositoryBaseBranchesSelector],
  (branches) => branches.map((branch) => branch.name),
  { memoizeOptions: { resultEqualityCheck: shallowEqualStrings } }
);

// Author-enriched: base + creator-username resolution. Output is identical to
// the previous lastLoadedRepositoryCombinedBranchesSelector so host UI is unchanged.
export const lastLoadedRepositoryCombinedBranchesSelector = createSelector(
  [
    hasLastLoadedRepositorySelector,
    lastLoadedRepositoryBranchesSelector,
    lastLoadedRepositoryDefaultBranchIdSelector,
    lastLoadedRepositoryDefaultBranchNameSelector,
    lastLoadedRepositorySelectedBranchNameSelector,
    lastLoadedRepositoryUsersSelector,
    lastLoadedRepositoryBranchListLoadingGateSelector,
  ],
  (
    hasRepository,
    branches,
    defaultBranchId,
    defaultBranchName,
    currentBranchName,
    users,
    isLoading
  ) => {
    // Callers that need the full set (not a partial in-progress list) opt in via
    // waitForAllEntries; return empty until the branch listing finishes.
    if (!hasRepository || isLoading) {
      return noBranchEntries;
    }

    const combinedBranchesList = combineBranchListsById(
      branches.local,
      branches.remote,
      users ?? STABLE_EMPTY_OBJECT
    );

    // Personal branches are UEFN-internal implementation details created when a user
    // saves locally before checking in. They flood the list and disappear once the
    // user commits, so hide them here.
    const visibleBranches = Object.values(combinedBranchesList).filter(
      (branch) => branch.category !== "personal"
    );

    return sortBranchList(
      visibleBranches,
      defaultBranchId,
      defaultBranchName,
      currentBranchName
    );
  }
);
