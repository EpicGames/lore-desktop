// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isCreatorPending } from "./isCreatorPending";
import { BranchCategory } from "../types/types";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { IResolvedUser } from "../state/slices/usersSlice";

const createBranch = (
  overrides: Partial<IBranchListEntry> = {}
): IBranchListEntry => ({
  id: "branch-1",
  name: "personal-abcd",
  category: BranchCategory.PERSONAL,
  latest: "rev-1",
  stack: [],
  creator: "user-1",
  created: 1000,
  isCurrent: false,
  location: LoreBranchLocation.LOCAL,
  archived: false,
  displayName: "personal-abcd",
  ...overrides,
});

const RESOLVED: { [userId: string]: IResolvedUser } = {
  "user-1": { name: "Ada Lovelace" },
};

const UNRESOLVED: { [userId: string]: IResolvedUser } = {
  "user-1": { name: "[Unknown user]", isUnresolved: true },
};

describe("isCreatorPending", () => {
  it("returns true when the creator has no users entry", () => {
    expect(isCreatorPending(createBranch(), {})).toBe(true);
  });

  it("returns false when the creator resolved to a name", () => {
    expect(isCreatorPending(createBranch(), RESOLVED)).toBe(false);
  });

  it("returns false when the creator is cached as unresolved", () => {
    expect(isCreatorPending(createBranch(), UNRESOLVED)).toBe(false);
  });

  it("returns false for a non-personal branch with no users entry", () => {
    expect(isCreatorPending(createBranch({ category: "" }), {})).toBe(false);
  });

  it("returns false for an undefined branch", () => {
    expect(isCreatorPending(undefined, {})).toBe(false);
  });

  it("returns true when another user resolved but this creator did not", () => {
    expect(
      isCreatorPending(createBranch({ creator: "user-2" }), RESOLVED)
    ).toBe(true);
  });
});
