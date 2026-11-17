// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  branchInfo,
  branchListBegin,
  branchListEnd,
  branchListEntry,
  complete,
  revisionHistoryEntry,
  revisionMetadataSequence,
} from "../upstreamEvents";
import {
  BRANCH_INFO_TAG,
  BRANCH_LIST_BEGIN_TAG,
  BRANCH_LIST_END_TAG,
  BRANCH_LIST_ENTRY_TAG,
  COMPLETE_TAG,
  LOCATION_LOCAL,
  LOCATION_REMOTE,
  METADATA_TAG,
  REVISION_HISTORY_ENTRY_TAG,
} from "../upstreamTags";

import type { Branch, Revision } from "@lore-vcs/desktop-plugins-sdk";

// Minimal fixture factories — only the fields the projection reads.
function makeBranch(overrides: Partial<Branch> = {}): Branch {
  return {
    id: "b1",
    name: "main",
    location: "local",
    category: "personal",
    stack: [],
    latest: "rev-tip",
    creator: "u1",
    created: 42,
    isCurrent: false,
    archived: false,
    ...overrides,
  } as Branch;
}

function makeRevision(overrides: Partial<Revision> = {}): Revision {
  return {
    revision: "rev-1",
    revisionNumber: 1,
    parent: ["parent-hash", ""],
    metadata: {},
    ...overrides,
  } as unknown as Revision;
}

// Envelope builders — the bundle's reducer matches on {tag, tagName, data}.

describe("branch-list envelopes", () => {
  it("builds a begin envelope carrying the location", () => {
    expect(branchListBegin(LOCATION_LOCAL)).toEqual({
      tag: BRANCH_LIST_BEGIN_TAG,
      tagName: "branchListBegin",
      data: { location: LOCATION_LOCAL },
    });
  });

  it("builds an end envelope carrying location and count", () => {
    expect(branchListEnd(LOCATION_REMOTE, 7)).toEqual({
      tag: BRANCH_LIST_END_TAG,
      tagName: "branchListEnd",
      data: { location: LOCATION_REMOTE, count: 7 },
    });
  });

  it("projects a branch entry with defaults for absent optional fields", () => {
    const b = makeBranch({
      id: "b9",
      name: "feature",
      category: undefined as unknown as Branch["category"],
      stack: undefined as unknown as Branch["stack"],
      latest: undefined as unknown as Branch["latest"],
      creator: undefined as unknown as Branch["creator"],
      created: undefined as unknown as Branch["created"],
      isCurrent: true,
      archived: false,
    });
    expect(branchListEntry(b, LOCATION_LOCAL)).toEqual({
      tag: BRANCH_LIST_ENTRY_TAG,
      tagName: "branchListEntry",
      data: {
        id: "b9",
        name: "feature",
        location: LOCATION_LOCAL,
        category: "personal",
        stack: [],
        latest: "",
        creator: "",
        created: 0,
        isCurrent: true,
        archived: false,
      },
    });
  });
});

describe("complete envelope", () => {
  it("builds the terminal complete envelope", () => {
    expect(complete()).toEqual({
      tag: COMPLETE_TAG,
      tagName: "complete",
      data: {},
    });
  });
});

// branchInfo projection — the crux of this suite. parent/branchPoint
// come from stack[0]; latest/latestRemote mirror by location.

describe("branchInfo projection", () => {
  it("derives parent and branchPoint from stack[0]", () => {
    const b = makeBranch({
      stack: [
        { branch: "parent-branch", revision: "fork-rev" },
        { branch: "grandparent", revision: "older-rev" },
      ] as unknown as Branch["stack"],
    });
    const env = branchInfo(b);
    expect(env.tag).toBe(BRANCH_INFO_TAG);
    const data = env.data as Record<string, unknown>;
    expect(data.parent).toBe("parent-branch");
    expect(data.branchPoint).toBe("fork-rev");
    expect(data.stack).toEqual(b.stack);
  });

  it("sends an empty stack when the branch has none", () => {
    const b = makeBranch({ stack: undefined as unknown as Branch["stack"] });
    const data = branchInfo(b).data as Record<string, unknown>;
    expect(data.stack).toEqual([]);
  });

  it("puts latest under `latest` and empties `latestRemote` for local branches", () => {
    const b = makeBranch({ location: "local", latest: "local-tip" });
    const data = branchInfo(b).data as Record<string, unknown>;
    expect(data.latest).toBe("local-tip");
    expect(data.latestRemote).toBe("");
  });

  it("puts latest under `latestRemote` and empties `latest` for remote branches", () => {
    const b = makeBranch({ location: "remote", latest: "remote-tip" });
    const data = branchInfo(b).data as Record<string, unknown>;
    expect(data.latest).toBe("");
    expect(data.latestRemote).toBe("remote-tip");
  });

  it("uses the genesis zero-sentinel (empty parent/branchPoint) for a root branch with no stack", () => {
    // A genesis-rooted branch (e.g. main) has an empty stack — there is
    // no fork point, so parent/branchPoint project to "".
    const b = makeBranch({ stack: [] });
    const data = branchInfo(b).data as Record<string, unknown>;
    expect(data.parent).toBe("");
    expect(data.branchPoint).toBe("");
  });
});

// revisionHistoryEntry — passes the parent tuple through verbatim,
// including the all-zeros genesis sentinel (never rewritten to "").

describe("revisionHistoryEntry", () => {
  it("passes the parent tuple through verbatim", () => {
    const env = revisionHistoryEntry({
      revision: "rev-2",
      revisionNumber: 2,
      parent: ["p0", "p1"],
    });
    expect(env).toEqual({
      tag: REVISION_HISTORY_ENTRY_TAG,
      tagName: "revisionHistoryEntry",
      data: {
        revision: "rev-2",
        revisionNumber: 2,
        parent: ["p0", "p1"],
      },
    });
  });

  it("preserves the all-zeros genesis sentinel in the parent slot", () => {
    const zeros = "0".repeat(64);
    const env = revisionHistoryEntry({
      revision: "genesis",
      revisionNumber: 0,
      parent: [zeros, ""],
    });
    const data = env.data as Record<string, unknown>;
    expect(data.parent).toEqual([zeros, ""]);
  });
});

// revisionMetadataSequence — verbatim passthrough of every metadata key.

describe("revisionMetadataSequence", () => {
  it("emits one metadata envelope per key, nesting the value under {data}", () => {
    const r = makeRevision({
      metadata: {
        title: "t",
        "restored-from": "rev-old",
      } as unknown as Revision["metadata"],
    });
    const seq = revisionMetadataSequence(r);
    expect(seq).toEqual([
      {
        tag: METADATA_TAG,
        tagName: "metadata",
        data: { key: "title", value: { data: "t" } },
      },
      {
        tag: METADATA_TAG,
        tagName: "metadata",
        data: { key: "restored-from", value: { data: "rev-old" } },
      },
    ]);
  });

  it("emits nothing for a revision with no metadata keys", () => {
    const r = makeRevision({ metadata: {} as unknown as Revision["metadata"] });
    expect(revisionMetadataSequence(r)).toEqual([]);
  });
});
