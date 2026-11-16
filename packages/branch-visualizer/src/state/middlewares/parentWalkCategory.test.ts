// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { createParentWalkCategoryQueue } from "./parentWalkCategory";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const archived = (
  id: string,
  category: string
): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.REMOTE,
  id,
  name: id,
  category,
  latest: "tip",
  stack: [],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: true,
});

const walk = (parentRevisionId: string) => ({
  parentRevisionId,
  walks: [{ onlyRemote: true }],
});

describe("createParentWalkCategoryQueue", () => {
  it("knows no category for a branch that is neither archived nor confirmed personal", () => {
    const queue = createParentWalkCategoryQueue();
    expect(queue.categoryOf("x", {})).toBeUndefined();
  });

  it("reads the category from archived metadata", () => {
    const queue = createParentWalkCategoryQueue();
    expect(queue.categoryOf("f", { f: archived("f", "default") })).toBe(
      "nonPersonal"
    );
    expect(queue.categoryOf("p", { p: archived("p", "personal") })).toBe(
      "personal"
    );
  });

  it("remembers a personal branch confirmed by BRANCH_INFO without archived metadata", () => {
    const queue = createParentWalkCategoryQueue();
    queue.markPersonal("bridge");
    expect(queue.categoryOf("bridge", {})).toBe("personal");
  });

  it("reports only the first enqueue per branch and hands all walks back on take", () => {
    const queue = createParentWalkCategoryQueue();
    expect(queue.enqueue("x", walk("p1"))).toBe(true);
    expect(queue.enqueue("x", walk("p2"))).toBe(false);
    expect(queue.enqueue("y", walk("p3"))).toBe(true);

    expect(queue.take("x")).toEqual([walk("p1"), walk("p2")]);
    expect(queue.take("x")).toEqual([]);
    expect(queue.enqueue("x", walk("p4"))).toBe(true);
  });

  it("forgets queued walks and confirmed personal branches on reset", () => {
    const queue = createParentWalkCategoryQueue();
    queue.markPersonal("bridge");
    queue.enqueue("x", walk("p1"));
    queue.reset();
    expect(queue.categoryOf("bridge", {})).toBeUndefined();
    expect(queue.take("x")).toEqual([]);
  });
});
