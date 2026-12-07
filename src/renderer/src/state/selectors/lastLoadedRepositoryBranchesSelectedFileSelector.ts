// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { sortBranchList } from "@renderer/utils/sortBranchList";
import { STABLE_EMPTY_OBJECT } from "@renderer/utils/stableReferences";

import { isRemoteBranchListingEnabledSelector } from "./branchFilterSelector";
import { lastLoadedRepositorySelectedBranchNameSelector } from "./lastLoadedRepositorySelectedBranchSelector";
import {
  hasLastLoadedRepositorySelector,
  lastLoadedRepositoryBranchListLoadingGateSelector,
  lastLoadedRepositoryBranchListSelector,
  lastLoadedRepositoryBranchListStatusSelector,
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

export const lastLoadedRepositoryIsListingLocalSelector = (state: RootState) =>
  lastLoadedRepositoryBranchListStatusSelector(state, "local").listing;

// No list for the repository has completed yet, so whatever entries exist are
// partial — whether the first fetch is still streaming or was cancelled midway.
// Pickers withhold them; once a list has completed, refreshes keep showing it.
export const lastLoadedRepositoryHasNoCompletedBranchListSelector =
  createSelector(
    [lastLoadedRepositoryBranchListSelector],
    (branchList) => !branchList?.hasCompletedBranchList
  );

// Remote entries that may be shown: none while Remote is off, so persisted
// remote-only rows never leak into pickers or the plugin API.
export const lastLoadedRepositoryEnabledRemoteBranchesSelector = createSelector(
  [
    lastLoadedRepositoryRemoteBranchesSelector,
    isRemoteBranchListingEnabledSelector,
  ],
  (remote, enabled) => (enabled || !remote ? remote : STABLE_EMPTY_OBJECT)
);

// Opening the switcher refetches when no list has completed, one is still loading,
// or the last local or remote listing failed (failures aren't cached, so it retries).
export const lastLoadedRepositoryBranchListNeedsRefetchSelector =
  createSelector(
    [
      hasLastLoadedRepositorySelector,
      lastLoadedRepositoryBranchListSelector,
      isRemoteBranchListingEnabledSelector,
    ],
    (hasRepository, branchList, remoteEnabled) => {
      if (!hasRepository) return false;
      if (!branchList) return true;
      return (
        !branchList.hasCompletedBranchList ||
        branchList.isListingBranches ||
        !!branchList.listStatus?.local.error ||
        (remoteEnabled && !!branchList.listStatus?.remote.error)
      );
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
    lastLoadedRepositoryEnabledRemoteBranchesSelector,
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
