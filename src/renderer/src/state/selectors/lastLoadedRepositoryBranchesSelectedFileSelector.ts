// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { sortBranchList } from "@renderer/utils/sortBranchList";

import { lastLoadedRepositorySelectedBranchNameSelector } from "./lastLoadedRepositorySelectedBranchSelector";
import {
  hasLastLoadedRepositorySelector,
  lastLoadedRepositoryBranchListLoadingGateSelector,
  lastLoadedRepositoryBranchListSelector,
  lastLoadedRepositoryDefaultBranchIdSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositoryLocalBranchesSelector,
  lastLoadedRepositoryRemoteBranchesSelector,
} from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const noBranches: {
  local: LoreBranchListEntryEventData[];
  remote: LoreBranchListEntryEventData[];
} = {
  local: [],
  remote: [],
};

export const lastLoadedRepositoryIsListingBranchesSelector = createSelector(
  [lastLoadedRepositoryBranchListSelector],
  (branchList) => branchList?.isListingBranches ?? false
);

// No list for the repository has completed yet, so whatever entries exist are
// partial — whether the first fetch is still streaming or was cancelled midway.
// Pickers withhold them; once a list has completed, refreshes keep showing it.
export const lastLoadedRepositoryHasNoCompletedBranchListSelector =
  createSelector(
    [lastLoadedRepositoryBranchListSelector],
    (branchList) => !branchList?.hasCompletedBranchList
  );

// True while no completed list exists for the repository, or one is still
// loading — the two states in which lastLoadedRepositoryBranchesSelector
// answers noBranches.
export const lastLoadedRepositoryBranchListIncompleteSelector = createSelector(
  [hasLastLoadedRepositorySelector, lastLoadedRepositoryBranchListSelector],
  (hasRepository, branchList) => {
    if (!hasRepository) return false;
    if (!branchList) return true;
    return !branchList.hasCompletedBranchList || branchList.isListingBranches;
  }
);

// Shared empty result for the branch-array selectors. Typed mutable to keep
// their output type unchanged; frozen so a stray mutation throws rather than
// corrupting every holder.
export const noBranchEntries = Object.freeze(
  []
) as unknown as LoreBranchListEntryEventData[];

export const lastLoadedRepositoryBranchesSelector = createSelector(
  [
    hasLastLoadedRepositorySelector,
    lastLoadedRepositoryLocalBranchesSelector,
    lastLoadedRepositoryRemoteBranchesSelector,
    lastLoadedRepositoryDefaultBranchIdSelector,
    lastLoadedRepositoryDefaultBranchNameSelector,
    lastLoadedRepositorySelectedBranchNameSelector,
    lastLoadedRepositoryBranchListLoadingGateSelector,
    (_state: RootState, _waitForAllEntries = false, shouldSort = false) =>
      shouldSort,
  ],
  (
    hasRepository,
    local,
    remote,
    defaultBranchId,
    defaultBranchName,
    currentBranchName,
    isLoading,
    shouldSort
  ) => {
    if (!hasRepository) {
      return noBranches;
    }

    // Personal branches are UEFN-internal; hide them from all branch pickers.
    const localList = Object.values(local ?? {}).filter(
      (b) => b.category !== "personal"
    );
    const remoteList = Object.values(remote ?? {}).filter(
      (b) => b.category !== "personal"
    );

    if (isLoading || (!localList.length && !remoteList.length)) {
      return noBranches;
    }

    return shouldSort
      ? {
          local: sortBranchList(
            localList,
            defaultBranchId,
            defaultBranchName,
            currentBranchName
          ),
          remote: sortBranchList(
            remoteList,
            defaultBranchId,
            defaultBranchName,
            currentBranchName
          ),
        }
      : {
          local: localList,
          remote: remoteList,
        };
  }
);
