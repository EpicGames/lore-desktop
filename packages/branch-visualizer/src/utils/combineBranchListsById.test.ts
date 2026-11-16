// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { combineBranchListsById } from "./combineBranchListsById";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const createBranch = (
  overrides: Partial<LoreBranchListEntryEventData> & { id: string }
): LoreBranchListEntryEventData => ({
  name: "branch",
  category: "",
  latest: "rev-1",
  stack: [],
  creator: "user-1",
  created: 1000,
  isCurrent: false,
  location: LoreBranchLocation.LOCAL,
  archived: false,
  ...overrides,
});

describe("combineBranchListsById", () => {
  it("returns empty array when both lists are empty", () => {
    const result = combineBranchListsById([], []);
    expect(result).toEqual([]);
  });

  it("returns first list when second list is empty", () => {
    const listA = [createBranch({ id: "b1", name: "main" })];
    const result = combineBranchListsById(listA, []);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("b1");
  });

  it("returns second list when first list is empty", () => {
    const listB = [createBranch({ id: "b1", name: "feature" })];
    const result = combineBranchListsById([], listB);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("b1");
  });

  it("combines branches with different ids", () => {
    const listA = [createBranch({ id: "b1", name: "main" })];
    const listB = [createBranch({ id: "b2", name: "feature" })];
    const result = combineBranchListsById(listA, listB);
    expect(result).toHaveLength(2);
    const ids = result.map((b) => b.id);
    expect(ids).toContain("b1");
    expect(ids).toContain("b2");
  });

  it("deduplicates branches with same id, keeping first list values", () => {
    const listA = [createBranch({ id: "b1", name: "from-list-a" })];
    const listB = [createBranch({ id: "b1", name: "from-list-b" })];
    const result = combineBranchListsById(listA, listB);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("from-list-a");
  });

  it("combines multiple branches from both lists", () => {
    const listA = [
      createBranch({ id: "b1", name: "main" }),
      createBranch({ id: "b2", name: "develop" }),
    ];
    const listB = [
      createBranch({ id: "b3", name: "feature-1" }),
      createBranch({ id: "b4", name: "feature-2" }),
    ];
    const result = combineBranchListsById(listA, listB);
    expect(result).toHaveLength(4);
  });

  it("handles partial overlap between lists", () => {
    const listA = [
      createBranch({ id: "b1", name: "main" }),
      createBranch({ id: "b2", name: "develop" }),
    ];
    const listB = [
      createBranch({ id: "b2", name: "develop-remote" }),
      createBranch({ id: "b3", name: "feature" }),
    ];
    const result = combineBranchListsById(listA, listB);
    expect(result).toHaveLength(3);
    const b2 = result.find((b) => b.id === "b2");
    expect(b2?.name).toBe("develop");
  });

  it("creates copies of branch objects", () => {
    const original = createBranch({ id: "b1", name: "main" });
    const listA = [original];
    const result = combineBranchListsById(listA, []);
    expect(result[0]).not.toBe(original);
    expect(result[0]).toEqual(original);
  });
});
