// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  indexRevisionHashes,
  internRevisionMetadata,
  shareParentHashes,
} from "./revisionCompaction";

import type { RevisionHistoryMetadata } from "../actions/loreRevisionHistory";

const metadata = (branch: string): RevisionHistoryMetadata =>
  ({
    repositoryId: "repo",
    branchKey: branch,
    branch,
    timestamp: 1,
    title: "t",
    message: "m",
    "created-by": "user-1",
    "committed-by": "user-1",
  }) as RevisionHistoryMetadata;

describe("revisionCompaction", () => {
  it("keeps metadata values equal while sharing string storage", () => {
    const a = internRevisionMetadata(metadata(["branch", "-1"].join("")));
    const b = internRevisionMetadata(metadata(["bran", "ch-1"].join("")));
    expect(a).toEqual(metadata("branch-1"));
    expect(b).toEqual(a);
  });

  it("maps parent hashes onto the batch's own revision strings", () => {
    const byHash = indexRevisionHashes([
      { event: { revision: "aaa" } },
      { event: { revision: "bbb" } },
    ]);
    const parent = ["bbb", "000"];
    expect(shareParentHashes(parent, byHash)).toEqual(["bbb", "000"]);
    expect(parent).toEqual(["bbb", "000"]);
  });
});
