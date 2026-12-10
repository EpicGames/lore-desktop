// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  extractBranchIdFromRevisionHistoryPayload,
  translateAuthUserInfoArgs,
  translateBranchInfoArgs,
  translateRevisionHistoryArgs,
  translateRevisionInfoArgs,
} from "../argsTranslation";

// translateRevisionHistoryArgs — the upstream bundle dispatches
// REVISION_HISTORY with `{Revision, Branch, Length, only_branch, date,
// Local, Remote}` (PascalCase + snake_case). The SDK FFI struct is
// camelCase: `{revision, branch, length, onlyBranch, date}`. This
// function is the single place that bridges the two.

describe("translateRevisionHistoryArgs", () => {
  it("maps PascalCase Branch/Revision/Length to camelCase", () => {
    const result = translateRevisionHistoryArgs({
      Revision: "h1",
      Branch: "b1",
      Length: 50,
      only_branch: true,
      date: 1700000000,
      Local: true,
      Remote: false,
    });

    expect(result).toEqual({
      revision: "h1",
      branch: "b1",
      length: 50,
      onlyBranch: true,
      date: 1700000000,
    });
  });

  it("accepts camelCase keys too (forward-compat with upstream changes)", () => {
    const result = translateRevisionHistoryArgs({
      revision: "h2",
      branch: "b2",
      length: 25,
      onlyBranch: false,
      date: 1700000001,
    });

    expect(result).toEqual({
      revision: "h2",
      branch: "b2",
      length: 25,
      onlyBranch: false,
      date: 1700000001,
    });
  });

  it("PascalCase takes precedence when both casings are present", () => {
    // Upstream's source-of-truth shape is PascalCase. If both arrive,
    // keep the upstream value rather than guessing.
    const result = translateRevisionHistoryArgs({
      Branch: "upstream-value",
      branch: "shouldnt-win",
    });

    expect(result.branch).toBe("upstream-value");
  });

  it("treats Length === -1 as undefined so the batcher can apply its ceiling", () => {
    const result = translateRevisionHistoryArgs({ Branch: "b1", Length: -1 });

    expect(result.branch).toBe("b1");
    expect(result.length).toBeUndefined();
  });

  it("treats Length === 2147483647 as undefined, the value the visualizer sends for no limit", () => {
    const result = translateRevisionHistoryArgs({
      Branch: "b1",
      Length: 2147483647,
    });

    expect(result.length).toBeUndefined();
  });

  it("treats length === -1 in camelCase too", () => {
    const result = translateRevisionHistoryArgs({ branch: "b1", length: -1 });

    expect(result.length).toBeUndefined();
  });

  it("returns empty object for missing input", () => {
    expect(translateRevisionHistoryArgs({})).toEqual({});
  });

  it("ignores non-object payloads", () => {
    expect(translateRevisionHistoryArgs(null)).toEqual({});
    expect(translateRevisionHistoryArgs(undefined)).toEqual({});
    expect(translateRevisionHistoryArgs("string")).toEqual({});
    expect(translateRevisionHistoryArgs(42)).toEqual({});
  });

  it("ignores empty-string Branch (upstream sends Branch:'' for Revision-only fetches)", () => {
    // The bundle's progressive-load + missing-parent paths set Revision
    // but omit Branch; some serializers send `Branch:""` instead of
    // omitting the key. Empty strings are not branch ids — drop them so
    // routing logic can rely on `branch` being undefined-or-real.
    const result = translateRevisionHistoryArgs({
      Revision: "h-old",
      Branch: "",
    });

    expect(result.revision).toBe("h-old");
    expect(result.branch).toBeUndefined();
  });

  it("ignores empty-string Revision too", () => {
    const result = translateRevisionHistoryArgs({
      Branch: "b1",
      Revision: "",
    });

    expect(result.branch).toBe("b1");
    expect(result.revision).toBeUndefined();
  });

  it("drops Local/Remote — they map to host-side globalArgs, not the FFI struct", () => {
    const result = translateRevisionHistoryArgs({
      Branch: "b1",
      Local: true,
      Remote: false,
    });

    expect(result).toEqual({ branch: "b1" });
    expect("Local" in result).toBe(false);
    expect("Remote" in result).toBe(false);
  });
});

// extractBranchIdFromRevisionHistoryPayload — routing helper used by
// the revision-history handler to decide between short-circuit and
// fall-through paths. Returns the branch id if the payload carries one
// (PascalCase or camelCase, non-empty), null otherwise.

describe("extractBranchIdFromRevisionHistoryPayload", () => {
  it("extracts PascalCase Branch", () => {
    expect(extractBranchIdFromRevisionHistoryPayload({ Branch: "b1" })).toBe(
      "b1"
    );
  });

  it("extracts camelCase branch", () => {
    expect(extractBranchIdFromRevisionHistoryPayload({ branch: "b2" })).toBe(
      "b2"
    );
  });

  it("prefers PascalCase when both present", () => {
    expect(
      extractBranchIdFromRevisionHistoryPayload({
        Branch: "winner",
        branch: "loser",
      })
    ).toBe("winner");
  });

  it("returns null when branch is missing", () => {
    expect(extractBranchIdFromRevisionHistoryPayload({})).toBeNull();
  });

  it("returns null when branch is empty string", () => {
    expect(
      extractBranchIdFromRevisionHistoryPayload({ Branch: "" })
    ).toBeNull();
    expect(
      extractBranchIdFromRevisionHistoryPayload({ branch: "" })
    ).toBeNull();
  });

  it("returns null for non-object inputs", () => {
    expect(extractBranchIdFromRevisionHistoryPayload(null)).toBeNull();
    expect(extractBranchIdFromRevisionHistoryPayload(undefined)).toBeNull();
    expect(
      extractBranchIdFromRevisionHistoryPayload("not an object")
    ).toBeNull();
  });
});

// translateBranchInfoArgs — the bundle dispatches BRANCH_INFO with
// `{Branch: id}`. SDK shape is `{branch: id}`. Same shape rules as
// the revision-history translator but trivially smaller.

describe("translateBranchInfoArgs", () => {
  it("maps PascalCase Branch to camelCase branch", () => {
    expect(translateBranchInfoArgs({ Branch: "b1" })).toEqual({
      branch: "b1",
    });
  });

  it("accepts camelCase branch", () => {
    expect(translateBranchInfoArgs({ branch: "b2" })).toEqual({
      branch: "b2",
    });
  });

  it("returns empty object when branch is missing or empty", () => {
    expect(translateBranchInfoArgs({})).toEqual({});
    expect(translateBranchInfoArgs({ Branch: "" })).toEqual({});
  });

  it("ignores non-object payloads", () => {
    expect(translateBranchInfoArgs(null)).toEqual({});
    expect(translateBranchInfoArgs(42)).toEqual({});
  });
});

// translateAuthUserInfoArgs — the bundle dispatches USER_INFO with
// `{Ids: string[]}` (PascalCase) when resolving user references, or
// no args at all when fetching the current user. SDK shape is
// `{userIds?: string[]}`.

describe("translateAuthUserInfoArgs", () => {
  it("maps PascalCase Ids to camelCase userIds", () => {
    expect(translateAuthUserInfoArgs({ Ids: ["u1", "u2"] })).toEqual({
      userIds: ["u1", "u2"],
    });
  });

  it("accepts camelCase userIds passthrough", () => {
    expect(translateAuthUserInfoArgs({ userIds: ["u3"] })).toEqual({
      userIds: ["u3"],
    });
  });

  it("returns empty object when no ids are present", () => {
    expect(translateAuthUserInfoArgs({})).toEqual({});
  });

  it("returns empty object for non-object payloads", () => {
    expect(translateAuthUserInfoArgs(null)).toEqual({});
    expect(translateAuthUserInfoArgs(undefined)).toEqual({});
  });

  it("ignores non-array Ids values", () => {
    expect(translateAuthUserInfoArgs({ Ids: "u1" })).toEqual({});
  });
});

// translateRevisionInfoArgs — bundle dispatches REVISION_INFO with no
// args (the focused-revision context is implicit on the upstream
// side) or occasionally with a Revision hash. SDK shape:
// `{revision?, delta?, metadata?}`.

describe("translateRevisionInfoArgs", () => {
  it("maps PascalCase Revision to camelCase revision", () => {
    expect(translateRevisionInfoArgs({ Revision: "h1" })).toEqual({
      revision: "h1",
    });
  });

  it("returns empty object when payload has no Revision", () => {
    expect(translateRevisionInfoArgs({})).toEqual({});
  });

  it("ignores non-object payloads", () => {
    expect(translateRevisionInfoArgs(null)).toEqual({});
  });

  it("preserves Delta/Metadata flags when present", () => {
    expect(
      translateRevisionInfoArgs({
        Revision: "h1",
        Delta: true,
        Metadata: false,
      })
    ).toEqual({ revision: "h1", delta: true, metadata: false });
  });
});
