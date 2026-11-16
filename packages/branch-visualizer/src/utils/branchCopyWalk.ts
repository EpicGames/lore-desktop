// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isEmptyOrZeros } from "./isEmptyOrZeros";
import { chainFrontier, isOnChain } from "./revisionChain";

import type { RevisionLookup } from "./revisionChain";

type LoadedRevision = {
  parent: readonly string[];
  metadata: { timestamp: number };
};

type RevisionBucket = Record<string, LoadedRevision | undefined> | undefined;

export type RevisionBuckets = {
  local: Record<string, RevisionBucket>;
  remote: Record<string, RevisionBucket>;
};

export type BranchCopy = {
  id: string;
  latest: string;
  stack?: ReadonlyArray<{ revision: string }>;
};

export type LocationKey = "local" | "remote";

export const locationKey = (location: LoreBranchLocation): LocationKey =>
  location === LoreBranchLocation.LOCAL ? "local" : "remote";

export const indexBranchCopies = <T extends BranchCopy>(
  copies: readonly T[]
): Record<string, T | undefined> => {
  const byId: Record<string, T | undefined> = Object.create(null);
  for (const copy of copies) byId[copy.id] = copy;
  return byId;
};

export const branchRevisionLookup = (
  buckets: RevisionBuckets,
  branchId: string
): RevisionLookup => {
  const local = buckets.local[branchId];
  const remote = buckets.remote[branchId];
  return (revisionId) => local?.[revisionId] ?? remote?.[revisionId];
};

const oldestRevisionIn = (bucket: RevisionBucket): string | undefined => {
  if (!bucket) return undefined;
  let oldestId: string | undefined;
  let oldestTimestamp = Infinity;
  for (const [id, revision] of Object.entries(bucket)) {
    const timestamp = revision?.metadata.timestamp;
    if (timestamp !== undefined && timestamp < oldestTimestamp) {
      oldestTimestamp = timestamp;
      oldestId = id;
    }
  }
  return oldestId;
};

const isWalkEnd = (
  lookup: RevisionLookup,
  revisionId: string,
  forkPoint: string | undefined
) => {
  const firstParent = lookup(revisionId)?.parent[0];
  if (firstParent === undefined) return false;
  return isEmptyOrZeros(firstParent) || firstParent === forkPoint;
};

export const walkStartForCopy = (
  buckets: RevisionBuckets,
  location: LoreBranchLocation,
  copy: BranchCopy
): string | undefined => {
  if (isEmptyOrZeros(copy.latest)) {
    return oldestRevisionIn(buckets[locationKey(location)][copy.id]);
  }
  const lookup = branchRevisionLookup(buckets, copy.id);
  return chainFrontier(lookup, copy.latest) ?? copy.latest;
};

export const isCopyComplete = (
  buckets: RevisionBuckets,
  location: LoreBranchLocation,
  copy: BranchCopy
): boolean => {
  const forkPoint = copy.stack?.[0]?.revision;
  const lookup = branchRevisionLookup(buckets, copy.id);
  if (isEmptyOrZeros(copy.latest)) {
    const start = oldestRevisionIn(buckets[locationKey(location)][copy.id]);
    return !start || isWalkEnd(lookup, start, forkPoint);
  }
  const frontier = chainFrontier(lookup, copy.latest);
  if (!frontier) return copy.latest === forkPoint;
  return isWalkEnd(lookup, frontier, forkPoint);
};

export const isRemoteCopyCoveredByLocal = (
  buckets: RevisionBuckets,
  local: BranchCopy | undefined,
  remote: BranchCopy
): boolean => {
  if (!local || local.id !== remote.id) return false;
  if (local.latest === remote.latest) return true;
  const lookup = branchRevisionLookup(buckets, remote.id);
  const remoteFrontier = chainFrontier(lookup, remote.latest);
  if (!remoteFrontier) return false;
  return isOnChain(lookup, local.latest, remoteFrontier);
};
