// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shardBranchRevisions } from "@renderer/state/slices/revisionShards";
import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryRevisionsSelector } from "../lastLoadedRepositoryRevisionsSelector";

import type { RootState } from "../../store";

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

interface RevisionSeed {
  revision: string;
  revisionNumber: number;
  parent?: [string, string];
  timestamp: number;
  "created-by"?: string;
  "committed-by"?: string;
  "merged-by"?: string;
}

// Builds the minimal RootState slice graph the revisions selector reads:
// repositories.list / lastLoadedRepositoryHash / currentUserOrgName,
// revisions.list / selectedRevisionsBranchId, and users.list.
function makeEntry(seed: RevisionSeed, repositoryId: string, branchId: string) {
  return {
    revision: seed.revision,
    revisionNumber: seed.revisionNumber,
    parent: seed.parent ?? [ZERO_HASH, ZERO_HASH],
    metadata: {
      repositoryId,
      branchKey: branchId,
      branch: branchId,
      timestamp: seed.timestamp,
      title: "",
      message: null,
      "merged-by": seed["merged-by"] ?? "",
      "created-by": seed["created-by"] ?? "",
      "committed-by": seed["committed-by"] ?? "",
      "reviewed-by": "",
      "change-request": "",
      "status-checks": "",
    },
  };
}

function makeState(
  seeds: RevisionSeed[],
  options: {
    currentRevision?: string;
    // Raw map-key -> entry pairs merged into the branch map after seeds. Lets a
    // test place two DIFFERENT keys that point to entries sharing one revision
    // hash, which the seed loop (keyed by seed.revision) cannot express because
    // the second assignment would overwrite the first.
    extraEntries?: Record<string, RevisionSeed>;
    // Resolved users for the repo (id -> { name }).
    users?: Record<string, { name: string }>;
    // Signed-in user's org name; must NOT leak into attribution.
    currentUserOrgName?: string | null;
  } = {}
): RootState {
  const repositoryId = "repo-1";
  const branchId = "main";

  const branchMap: Record<string, unknown> = {};
  for (const seed of seeds) {
    branchMap[seed.revision] = makeEntry(seed, repositoryId, branchId);
  }
  for (const [key, seed] of Object.entries(options.extraEntries ?? {})) {
    branchMap[key] = makeEntry(seed, repositoryId, branchId);
  }

  return {
    repositories: {
      list: {
        [repositoryId]: {
          id: repositoryId,
          statusRevision: {
            branch: branchId,
            branchName: branchId,
            revision: options.currentRevision,
          },
        },
      },
      lastLoadedRepositoryHash: repositoryId,
      currentUserOrgName: options.currentUserOrgName ?? null,
    },
    revisions: {
      list: { [repositoryId]: shardBranchRevisions({ [branchId]: branchMap }) },
      selectedRevisionsBranchId: branchId,
    },
    branches: {
      list: {
        [repositoryId]: {
          local: {
            [branchId]: { id: branchId, name: branchId, isCurrent: true },
          },
        },
      },
      selectedBranchId: branchId,
      defaultBranchName: branchId,
    },
    users: { list: { [repositoryId]: options.users ?? {} } },
  } as unknown as RootState;
}

describe("lastLoadedRepositoryRevisionsSelector", () => {
  it("orders revisions by revisionNumber descending", () => {
    // Insertion order intentionally scrambled (mimics fresh entries merging
    // into a stale map across a branch switch).
    const state = makeState([
      { revision: "r658", revisionNumber: 658, timestamp: 1000 },
      { revision: "r1130", revisionNumber: 1130, timestamp: 2000 },
      { revision: "r683", revisionNumber: 683, timestamp: 1500 },
      { revision: "r1129", revisionNumber: 1129, timestamp: 1999 },
    ]);

    const result = lastLoadedRepositoryRevisionsSelector(state);

    expect(result.map((r) => r.revisionNumber)).toEqual([1130, 1129, 683, 658]);
  });

  it("keeps higher revisionNumbers above lower ones even when timestamps tie", () => {
    // Equal timestamps used to leave ordering to insertion order under the
    // old timestamp-only comparator; revisionNumber now disambiguates.
    const state = makeState([
      { revision: "rA", revisionNumber: 10, timestamp: 5000 },
      { revision: "rB", revisionNumber: 12, timestamp: 5000 },
      { revision: "rC", revisionNumber: 11, timestamp: 5000 },
    ]);

    const result = lastLoadedRepositoryRevisionsSelector(state);

    expect(result.map((r) => r.revisionNumber)).toEqual([12, 11, 10]);
  });

  it("leads with genuinely-ahead remote revisions and keeps local head in sequence", () => {
    // currentRevision (local head) r100 has parent r99; r101/r102 are remote
    // revisions ahead of the local head. A single global revisionNumber sort
    // puts the higher (ahead) remote revisions on top without a partition.
    const state = makeState(
      [
        { revision: "r99", revisionNumber: 99, timestamp: 100 },
        {
          revision: "r100",
          revisionNumber: 100,
          parent: ["r99", ZERO_HASH],
          timestamp: 200,
        },
        { revision: "r101", revisionNumber: 101, timestamp: 300 },
        { revision: "r102", revisionNumber: 102, timestamp: 400 },
      ],
      { currentRevision: "r100" }
    );

    const result = lastLoadedRepositoryRevisionsSelector(state);

    expect(result.map((r) => r.revisionNumber)).toEqual([102, 101, 100, 99]);
  });

  it("sinks old/stale low-numbered revisions below recent ones", () => {
    // Reproduces the reported bug: stale cross-branch entries (revisionNumber
    // 1-5, distinct lineage, not in the current head's ancestry) must NOT float
    // to the top above the recent history (1121+). The old partition forced
    // these non-ancestors to the top; a global revisionNumber sort sinks them.
    const state = makeState(
      [
        { revision: "r1", revisionNumber: 1, timestamp: 10 },
        { revision: "r3", revisionNumber: 3, timestamp: 30 },
        { revision: "r5", revisionNumber: 5, timestamp: 50 },
        { revision: "r1121", revisionNumber: 1121, timestamp: 1121000 },
        {
          revision: "r1122",
          revisionNumber: 1122,
          parent: ["r1121", ZERO_HASH],
          timestamp: 1122000,
        },
      ],
      { currentRevision: "r1122" }
    );

    const result = lastLoadedRepositoryRevisionsSelector(state);

    expect(result.map((r) => r.revisionNumber)).toEqual([1122, 1121, 5, 3, 1]);
  });

  it("deduplicates entries sharing a revision id under different map keys", () => {
    // The slice keys by revision hash so duplicates can't normally accumulate,
    // but the selector dedups defensively against a future multi-bucket merge.
    // Place two DISTINCT map keys ("dup-a", "dup-b") whose entries share the
    // revision id "dup" — only reachable via extraEntries, since the seed loop
    // keyed by revision would collapse them before the selector runs.
    const state = makeState(
      [{ revision: "other", revisionNumber: 8, timestamp: 800 }],
      {
        extraEntries: {
          "dup-a": { revision: "dup", revisionNumber: 7, timestamp: 700 },
          "dup-b": { revision: "dup", revisionNumber: 7, timestamp: 700 },
        },
      }
    );

    const result = lastLoadedRepositoryRevisionsSelector(state);

    expect(result.map((r) => r.revision)).toEqual(["other", "dup"]);
  });

  it("resolves author usernames from authorship ids", () => {
    const state = makeState(
      [
        {
          revision: "r1",
          revisionNumber: 1,
          timestamp: 100,
          "created-by": "user-a",
          "committed-by": "user-a",
        },
      ],
      { users: { "user-a": { name: "alice" } } }
    );

    const [rev] = lastLoadedRepositoryRevisionsSelector(state);

    expect(rev.metadata["created-by-username"]).toBe("alice");
    expect(rev.metadata["committed-by-username"]).toBe("alice");
  });

  it("does NOT attribute unattributed revisions to the signed-in user", () => {
    // No authorship ids: username must stay undefined (UI shows "unknown user")
    // rather than being stamped with the signed-in user.
    const state = makeState(
      [{ revision: "r1", revisionNumber: 1, timestamp: 100 }],
      {
        users: { "self-id": { name: "jane.doe" } },
        currentUserOrgName: "jane.doe",
      }
    );

    const [rev] = lastLoadedRepositoryRevisionsSelector(state);

    expect(rev.metadata["created-by-username"]).toBeUndefined();
    expect(rev.metadata["committed-by-username"]).toBeUndefined();
    expect(rev.metadata["created-by"]).toBe("");
    expect(rev.metadata["committed-by"]).toBe("");
  });

  it("leaves username undefined when the author id is not yet resolved", () => {
    const state = makeState(
      [
        {
          revision: "r1",
          revisionNumber: 1,
          timestamp: 100,
          "created-by": "unresolved-id",
        },
      ],
      { users: {} }
    );

    const [rev] = lastLoadedRepositoryRevisionsSelector(state);

    expect(rev.metadata["created-by-username"]).toBeUndefined();
    // The id is preserved so the avatar color stays stable and resolution can
    // fill the name in later.
    expect(rev.metadata["created-by"]).toBe("unresolved-id");
  });
});
