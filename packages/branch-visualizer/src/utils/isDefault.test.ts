// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isDefault } from "./isDefault";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const createBranch = (
  overrides: Partial<LoreBranchListEntryEventData> = {}
): LoreBranchListEntryEventData => ({
  id: "branch-1",
  name: "main",
  category: "default",
  latest: "rev-1",
  stack: [],
  creator: "user-1",
  created: 1000,
  isCurrent: false,
  location: LoreBranchLocation.LOCAL,
  archived: false,
  ...overrides,
});

describe("isDefault", () => {
  it("returns false for undefined branch", () => {
    expect(isDefault(undefined)).toBe(false);
  });

  it("returns true for branch named 'main'", () => {
    expect(isDefault(createBranch({ name: "main" }))).toBe(true);
  });

  it("returns true for branch named 'master'", () => {
    expect(isDefault(createBranch({ name: "master" }))).toBe(true);
  });

  it("returns false for other branch names", () => {
    expect(isDefault(createBranch({ name: "feature" }))).toBe(false);
  });

  it("is case-sensitive", () => {
    expect(isDefault(createBranch({ name: "Main" }))).toBe(false);
    expect(isDefault(createBranch({ name: "MAIN" }))).toBe(false);
  });

  it("returns true for IBranchListEntry named 'main'", () => {
    const branch: IBranchListEntry = {
      ...createBranch({ name: "main" }),
      displayName: "main",
    };
    expect(isDefault(branch)).toBe(true);
  });
});
