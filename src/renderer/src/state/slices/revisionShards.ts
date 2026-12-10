// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A repository's revision buckets, grouped into a fixed number of shards by
// branch id. Immer copies every object on the path to a write, so a flat
// branch-id map costs O(branches) per write; Branch Explorer writes once per
// walk, which made a 12,000-branch load O(n²). A shard keeps that copy to
// about branches / REVISION_SHARD_COUNT keys.
export type RevisionShards<Entry> = {
  [shard: string]: { [branchId: string]: { [revisionHash: string]: Entry } };
};

export const REVISION_SHARD_COUNT = 128;

// FNV-1a: cheap and stable across sessions, so a branch keeps its shard.
export const revisionShardOf = (branchId: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < branchId.length; i++) {
    hash ^= branchId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return String((hash >>> 0) % REVISION_SHARD_COUNT);
};

export const getBranchRevisions = <Entry>(
  shards: RevisionShards<Entry> | undefined,
  branchId: string
): { [revisionHash: string]: Entry } | undefined =>
  shards?.[revisionShardOf(branchId)]?.[branchId];

// Creates the shard and bucket when missing. Keys are branch ids and
// revision hashes, so both maps are null-prototype.
export const ensureBranchRevisions = <Entry>(
  shards: RevisionShards<Entry>,
  branchId: string
): { [revisionHash: string]: Entry } => {
  const shard = (shards[revisionShardOf(branchId)] ??= Object.create(null));
  return (shard[branchId] ??= Object.create(null));
};

export const deleteBranchRevisions = <Entry>(
  shards: RevisionShards<Entry>,
  branchId: string
): void => {
  const key = revisionShardOf(branchId);
  const shard = shards[key];
  if (!shard || !(branchId in shard)) return;
  delete shard[branchId];
  if (Object.keys(shard).length === 0) delete shards[key];
};

export const forEachBranchRevisions = <Entry>(
  shards: RevisionShards<Entry> | undefined,
  visit: (
    branchId: string,
    revisions: { [revisionHash: string]: Entry }
  ) => void
): void => {
  if (!shards) return;
  for (const shard of Object.values(shards)) {
    for (const [branchId, revisions] of Object.entries(shard)) {
      visit(branchId, revisions);
    }
  }
};

// Builds the sharded shape from a plain `{ [branchId]: bucket }` map, for
// fixtures and tests that describe state per branch.
export const shardBranchRevisions = <Entry>(byBranch: {
  [branchId: string]: { [revisionHash: string]: Entry };
}): RevisionShards<Entry> => {
  const shards: RevisionShards<Entry> = Object.create(null);
  for (const [branchId, revisions] of Object.entries(byBranch)) {
    const key = revisionShardOf(branchId);
    (shards[key] ??= Object.create(null))[branchId] = revisions;
  }
  return shards;
};
