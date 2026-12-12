// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RevisionHistoryMetadata } from "../actions/loreRevisionHistory";

const INTERN_LIMIT = 50_000;
let interned: Record<string, string> = Object.create(null);
let internedCount = 0;

const ZERO_HASH = /^0+$/;

export const internString = (value: string): string => {
  if (value.length === 0) return value;
  const existing = interned[value];
  if (existing !== undefined) return existing;
  if (internedCount >= INTERN_LIMIT) {
    interned = Object.create(null);
    internedCount = 0;
  }
  interned[value] = value;
  internedCount++;
  return value;
};

const INTERNED_METADATA_KEYS = [
  "repositoryId",
  "branchKey",
  "branch",
  "merged-by",
  "created-by",
  "committed-by",
  "reviewed-by",
  "change-request",
  "status-checks",
] as const;

export const internRevisionMetadata = (
  metadata: RevisionHistoryMetadata
): RevisionHistoryMetadata => {
  const compact = { ...metadata };
  for (const key of INTERNED_METADATA_KEYS) {
    const value = compact[key];
    if (typeof value === "string") compact[key] = internString(value);
  }
  return compact;
};

export const indexRevisionHashes = (
  entries: ReadonlyArray<{ event: { revision: string } }>
): Record<string, string> => {
  const byHash: Record<string, string> = Object.create(null);
  for (const { event } of entries) byHash[event.revision] = event.revision;
  return byHash;
};

export const shareParentHashes = <T extends string[] | undefined>(
  parent: T,
  byHash: Record<string, string>
): T =>
  parent?.map(
    (hash) => byHash[hash] ?? (ZERO_HASH.test(hash) ? internString(hash) : hash)
  ) as T;
