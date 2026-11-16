// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isCopyComplete, walkStartForCopy } from "./branchCopyWalk";

import type { RevisionBuckets } from "./branchCopyWalk";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export interface IHiddenArchivedParentRevision {
  revisionId: string;
  onlyLocal?: boolean;
  onlyRemote: boolean;
}

export type HiddenArchivedParents = Record<
  string,
  IHiddenArchivedParentRevision[]
>;

export interface IHiddenArchivedParentWalk extends IHiddenArchivedParentRevision {
  branchId: string;
}

type EdgeOnlyRevision = {
  parent: readonly string[];
  metadata: { branch: string; timestamp: number };
};

interface IHiddenArchivedParentWalkInputs {
  hiddenArchivedParents: HiddenArchivedParents;
  archivedBranches: Record<string, LoreBranchListEntryEventData>;
  revealedArchivedBranchIds: readonly string[];
  revisions: RevisionBuckets;
  parentResolutionRevisions: Record<string, EdgeOnlyRevision>;
}

const groupEdgeOnlyRevisions = (
  revisions: Record<string, EdgeOnlyRevision>,
  branchIds: readonly string[]
) => {
  const wanted: Record<string, true> = Object.create(null);
  for (const branchId of branchIds) wanted[branchId] = true;
  const byBranch: Record<
    string,
    Record<string, EdgeOnlyRevision>
  > = Object.create(null);
  for (const [revisionId, revision] of Object.entries(revisions)) {
    const branchId = revision.metadata.branch;
    if (!wanted[branchId]) continue;
    (byBranch[branchId] ??= Object.create(null))[revisionId] = revision;
  }
  return byBranch;
};

export const pendingHiddenArchivedParentWalks = ({
  hiddenArchivedParents,
  archivedBranches,
  revealedArchivedBranchIds,
  revisions,
  parentResolutionRevisions,
}: IHiddenArchivedParentWalkInputs): IHiddenArchivedParentWalk[] => {
  const branchIds = Object.keys(hiddenArchivedParents);
  if (branchIds.length === 0) return [];
  const edgeOnlyByBranch = groupEdgeOnlyRevisions(
    parentResolutionRevisions,
    branchIds
  );
  const walks: IHiddenArchivedParentWalk[] = [];
  const seen: Record<string, true> = Object.create(null);
  for (const branchId of branchIds) {
    if (revealedArchivedBranchIds.includes(branchId)) continue;
    const meta = archivedBranches[branchId];
    if (!meta) continue;
    const buckets: RevisionBuckets = {
      local: { [branchId]: revisions.local[branchId] },
      remote: {
        [branchId]: {
          ...revisions.remote[branchId],
          ...edgeOnlyByBranch[branchId],
        },
      },
    };
    for (const parent of hiddenArchivedParents[branchId]) {
      const copy = {
        id: branchId,
        latest: parent.revisionId,
        stack: meta.stack,
      };
      if (isCopyComplete(buckets, LoreBranchLocation.REMOTE, copy)) continue;
      const start = walkStartForCopy(buckets, LoreBranchLocation.REMOTE, copy);
      if (!start) continue;
      const key = `${branchId}:${start}`;
      if (seen[key]) continue;
      seen[key] = true;
      walks.push({
        branchId,
        revisionId: start,
        onlyLocal: parent.onlyLocal,
        onlyRemote: parent.onlyRemote,
      });
    }
  }
  return walks;
};
