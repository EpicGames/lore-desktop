// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { createSelector } from "@reduxjs/toolkit";

import { selectRevealedArchivedBranchIds } from "./selectRevealedArchivedBranchIds";
import { branchRevisionLookup } from "../../utils/branchCopyWalk";
import { combineBranchListsById } from "../../utils/combineBranchListsById";
import { isEmptyArchivedBranch } from "../../utils/isEmptyArchivedBranch";
import { isEmptyOrZeros } from "../../utils/isEmptyOrZeros";
import { isPersonal } from "../../utils/isPersonal";
import { unresolvedUserName } from "../../utils/unresolvedUserName";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export interface IBranchListEntry extends LoreBranchListEntryEventData {
  displayName: string;
}

export const selectBranches = createSelector(
  [
    (state: RootState) => state.branchesSlice.list,
    (state: RootState) => state.usersSlice.list,
    (state: RootState) => state.usersSlice.currentUserId,
    (state: RootState) => state.filtersSlice,
    (state: RootState) => state.languageSlice.language,
  ],
  (branches, users, currentUserId, filters): IBranchListEntry[] => {
    const combinedBranchesList = combineBranchListsById(
      branches.local,
      branches.remote
    );

    const { showAllPersonalBranches, shownPersonalBranchOwners } = filters;
    const ownersSet = new Set(shownPersonalBranchOwners);

    return combinedBranchesList
      .filter((branch) => {
        if (!isPersonal(branch)) return true;
        if (currentUserId && branch.creator === currentUserId) return true;
        if (showAllPersonalBranches) return true;
        return ownersSet.has(branch.creator);
      })
      .map((branchData) => {
        let displayName = branchData.name;
        if (isPersonal(branchData)) {
          const author =
            users[branchData.creator]?.name ?? unresolvedUserName();
          displayName = `${author}+${branchData.name.slice(-4)}`;
        }
        return { ...branchData, displayName };
      });
  }
);

export const selectEmptyBranches = createSelector(
  [
    selectBranches,
    (state: RootState) => state.revisionsSlice.list,
    (state: RootState) => state.revisionsSlice.revisionsLoaded,
    (state: RootState) => state.branchesSlice.archivedBranches,
    selectRevealedArchivedBranchIds,
  ],
  (
    branches,
    revisions,
    revisionsLoaded,
    archivedBranches,
    revealedArchivedIds
  ): IBranchListEntry[] => {
    const localRevisions = revisions.local;
    const remoteRevisions = revisions.remote;

    const activeEmpty = branches.filter((branch) => {
      const locationKey =
        branch.location === LoreBranchLocation.LOCAL ? "local" : "remote";
      const isLoaded = revisionsLoaded[locationKey][branch.id] === true;
      if (!isLoaded) return false;
      return !localRevisions[branch.id] && !remoteRevisions[branch.id];
    });

    const revealedEmptyArchived: IBranchListEntry[] = [];
    for (const id of revealedArchivedIds) {
      const meta = archivedBranches[id];
      if (!meta) continue;
      if (!isEmptyArchivedBranch(meta)) continue;
      revealedEmptyArchived.push({ ...meta, displayName: meta.name });
    }

    return revealedEmptyArchived.length === 0
      ? activeEmpty
      : [...activeEmpty, ...revealedEmptyArchived];
  }
);

export const selectBranchById = createSelector(
  [selectBranches, (_state: RootState, branchId: string) => branchId],
  (branches, branchId): IBranchListEntry | undefined => {
    return branches.find((b) => b.id === branchId);
  }
);

export const selectKnownBranchById = createSelector(
  [
    (state: RootState) => state.branchesSlice.list,
    (state: RootState) => state.branchesSlice.archivedBranches,
    (_state: RootState, branchId: string) => branchId,
  ],
  (
    list,
    archivedBranches,
    branchId
  ): LoreBranchListEntryEventData | undefined =>
    list.local.find((b) => b.id === branchId) ??
    list.remote.find((b) => b.id === branchId) ??
    archivedBranches[branchId]
);

export const selectCurrentBranchId = (state: RootState): string | null => {
  return state.branchesSlice.currentBranchId;
};

const EMPTY_PUSHED_MAP: { [revisionId: string]: boolean } = {};

const selectCurrentBranchRemoteTip = (state: RootState): string | null => {
  const currentBranchId = state.branchesSlice.currentBranchId;
  if (!currentBranchId) return null;
  const remoteEntry = state.branchesSlice.list.remote.find(
    (b) => b.id === currentBranchId
  );
  return remoteEntry?.latest ?? null;
};

export const selectPushedRevisionsForCurrentBranch = createSelector(
  [
    selectCurrentBranchId,
    (state: RootState) => state.revisionsSlice.list,
    selectCurrentBranchRemoteTip,
  ],
  (
    currentBranchId,
    revisions,
    remoteTip
  ): { [revisionId: string]: boolean } => {
    if (!currentBranchId) {
      return EMPTY_PUSHED_MAP;
    }

    const pushedMap: { [revisionId: string]: boolean } = {};
    for (const revisionId of Object.keys(
      revisions.remote[currentBranchId] || {}
    )) {
      pushedMap[revisionId] = true;
    }

    if (!remoteTip || isEmptyOrZeros(remoteTip)) return pushedMap;
    const lookup = branchRevisionLookup(revisions, currentBranchId);
    const visited: Record<string, true> = Object.create(null);
    let current: string | undefined = remoteTip;
    while (current && !visited[current]) {
      const revision = lookup(current);
      if (!revision) break;
      visited[current] = true;
      pushedMap[current] = true;
      current = revision.parent[0];
    }

    return pushedMap;
  }
);
