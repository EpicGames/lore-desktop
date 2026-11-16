// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import { deriveRevisionTitle } from "./deriveRevisionTitle";
import { lastLoadedRepositorySelector } from "./lastLoadedRepositorySelector";
import { revisionsHistorySelectedBranchIdSelector } from "./revisionsHistorySelectedBranchIdSelector";

import type { RevisionHistoryMetadata } from "../actions/loreRevisionHistory";
import type { RootState } from "../store";
import type { LoreRevisionHistoryEntryEventData } from "@lore-vcs/sdk/types/events";

export type RevisionHistoryMetadataResolved = RevisionHistoryMetadata & {
  "committed-by-username"?: string;
  "reviewed-by-username"?: string;
  "created-by-username"?: string;
  "merged-by-username"?: string;
  mergeFrom?: string;
  mergeTo?: string;
  revertedFrom?: string;
  cherryPickedFrom?: string;
};

type RevisionEntry = LoreRevisionHistoryEntryEventData & {
  metadata: RevisionHistoryMetadata;
};

// Dedup by revision hash and sort by revisionNumber DESC with timestamp tiebreak.
// Shared by the host's selected-branch selector and the per-branch factory below.
export function dedupAndSortRevisions(
  branchRevisions: Record<string, RevisionEntry> | undefined
): RevisionEntry[] {
  if (!branchRevisions) return [];

  const allRevisions = Object.values(branchRevisions);
  const byHash: Record<string, RevisionEntry> = Object.create(null);
  for (const rev of allRevisions) {
    byHash[rev.revision] = rev;
  }
  const revisions = Object.values(byHash);

  // Global descending sort by revisionNumber (monotonic along a branch's
  // lineage), newest first. Timestamp only breaks ties on equal revisionNumber.
  revisions.sort((a, b) => {
    const numberDelta = b.revisionNumber - a.revisionNumber;
    if (numberDelta !== 0) return numberDelta;
    return Number(b.metadata.timestamp) - Number(a.metadata.timestamp);
  });

  return revisions;
}

// Per-branch selector factory. Caches one selector instance per branchId so
// createSelector's size-1 memo works correctly across repeated calls.
const branchSelectorCache: Record<
  string,
  ReturnType<typeof createSelector>
> = Object.create(null);

export function selectRevisionsForBranch(
  state: RootState,
  repositoryId: string | undefined,
  branchId: string
): RevisionEntry[] {
  if (!repositoryId) return [];
  let selector = branchSelectorCache[`${repositoryId}:${branchId}`];
  if (!selector) {
    selector = createSelector(
      [(s: RootState) => s.revisions.list[repositoryId]?.[branchId]],
      dedupAndSortRevisions
    );
    branchSelectorCache[`${repositoryId}:${branchId}`] = selector;
  }
  return (selector as (state: RootState) => RevisionEntry[])(state);
}

const selectRepositoryId = createSelector(
  lastLoadedRepositorySelector,
  (repo) => repo?.id
);

// Resolves the selected branch's revision map. Inputs are the repo id and
// selected branch id, so reselect recomputes only when one of those changes,
// not on every state.revisions.list mutation in other branches/repos.
const selectedBranchRevisionsSelector = createSelector(
  [
    selectRepositoryId,
    (state: RootState) => state.revisions.list,
    revisionsHistorySelectedBranchIdSelector,
  ],
  (repositoryId, list, selectedBranchId) => {
    if (!repositoryId || !selectedBranchId) return undefined;
    return list[repositoryId]?.[selectedBranchId];
  }
);

// Sort by the SDK's monotonic revisionNumber. Recomputes only when the selected
// branch's revision map reference changes.
const sortedRevisionsSelector = createSelector(
  [selectedBranchRevisionsSelector],
  dedupAndSortRevisions
);

// Enrich with usernames. Cheap recompute when users change; skips the sort.
export const lastLoadedRepositoryRevisionsSelector = createSelector(
  [
    sortedRevisionsSelector,
    selectRepositoryId,
    (state: RootState) => state.users.list,
  ],
  (revisions, repositoryId, users) => {
    if (!repositoryId || revisions.length === 0) {
      return [];
    }

    const repositoryUsers = users[repositoryId] || {};

    return revisions.map((revision) => {
      const {
        title,
        content,
        mergeFrom,
        mergeTo,
        revertedFrom,
        cherryPickedFrom,
      } = deriveRevisionTitle(revision);

      const committedById = revision.metadata["committed-by"];
      const createdById = revision.metadata["created-by"];

      // Resolve strictly from authorship ids. Missing/unresolved id leaves the
      // name undefined (UI shows "unknown user") rather than mis-attributing the
      // revision to the signed-in user.
      const committedByUsername = repositoryUsers[committedById]?.name;
      const createdByUsername = repositoryUsers[createdById]?.name;

      return {
        ...revision,
        metadata: {
          ...revision.metadata,
          title,
          message: content,
          mergeFrom,
          mergeTo,
          revertedFrom,
          cherryPickedFrom,
          "committed-by": committedById || "",
          "created-by": createdById || "",
          "committed-by-username": committedByUsername,
          "reviewed-by-username":
            repositoryUsers[revision.metadata["reviewed-by"]]?.name,
          "created-by-username": createdByUsername,
          "merged-by-username":
            repositoryUsers[revision.metadata["merged-by"]]?.name,
          timestamp: Number(revision.metadata["timestamp"]),
        } as RevisionHistoryMetadataResolved,
      };
    });
  }
);
