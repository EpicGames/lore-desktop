// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { isDefaultBranch, sortBranchList } from "./sortBranchList";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const branch = (
  id: string,
  name: string,
  created = 0
): LoreBranchListEntryEventData =>
  ({ id, name, created }) as unknown as LoreBranchListEntryEventData;

describe("isDefaultBranch", () => {
  it("matches by id when the default id is known, even if the name differs", () => {
    const renamed = branch("default-id", "not-main");
    expect(isDefaultBranch(renamed, "default-id", "main")).toBe(true);
  });

  it("does not match a branch that merely shares the default's name when an id is known", () => {
    // e.g. a feature branch literally named "main" while the real default's
    // id is something else — the id must win, not the name.
    const impostor = branch("other-id", "main");
    expect(isDefaultBranch(impostor, "default-id", "main")).toBe(false);
  });

  it("falls back to the name when no default id is known", () => {
    const main = branch("some-id", "main");
    expect(isDefaultBranch(main, undefined, "main")).toBe(true);
  });
});

describe("sortBranchList", () => {
  it("puts the default branch first, by id", () => {
    const list = [
      branch("b", "feature", 2),
      branch("a", "trunk", 1),
      branch("c", "another", 3),
    ];

    const sorted = sortBranchList(list, "a", "trunk");

    expect(sorted[0].id).toBe("a");
  });

  it("puts the current branch second when it isn't the default", () => {
    const list = [
      branch("a", "trunk", 1),
      branch("b", "feature", 2),
      branch("c", "another", 3),
    ];

    const sorted = sortBranchList(list, "a", "trunk", "feature");

    expect(sorted.map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("orders the rest by creation time, newest first", () => {
    const list = [
      branch("a", "trunk", 1),
      branch("b", "old", 2),
      branch("c", "new", 5),
    ];

    const sorted = sortBranchList(list, "a", "trunk");

    expect(sorted.map((b) => b.id)).toEqual(["a", "c", "b"]);
  });

  it("falls back to name-based default detection when no id is known", () => {
    const list = [branch("b", "feature", 2), branch("a", "main", 1)];

    const sorted = sortBranchList(list, undefined, "main");

    expect(sorted[0].id).toBe("a");
  });
});
