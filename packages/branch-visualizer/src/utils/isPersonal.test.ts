// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isPersonal } from "./isPersonal";
import { BranchCategory } from "../types/types";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const createBranch = (
  overrides: Partial<LoreBranchListEntryEventData> = {}
): LoreBranchListEntryEventData => ({
  id: "branch-1",
  name: "main",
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

describe("isPersonal", () => {
  it("returns false for undefined branch", () => {
    expect(isPersonal(undefined)).toBe(false);
  });

  it("returns false for branch with empty category", () => {
    const branch = createBranch({ category: "" });
    expect(isPersonal(branch)).toBe(false);
  });

  it("returns false for branch with non-personal category", () => {
    const branch = createBranch({ category: "default" });
    expect(isPersonal(branch)).toBe(false);
  });

  it("returns false for branch with arbitrary string category", () => {
    const branch = createBranch({ category: "feature" });
    expect(isPersonal(branch)).toBe(false);
  });

  it("returns true for branch with personal category", () => {
    const branch = createBranch({ category: BranchCategory.PERSONAL });
    expect(isPersonal(branch)).toBe(true);
  });

  it("returns true for IBranchListEntry with personal category", () => {
    const branch: IBranchListEntry = {
      ...createBranch({ category: BranchCategory.PERSONAL }),
      displayName: "Personal Branch",
    };
    expect(isPersonal(branch)).toBe(true);
  });

  it("returns false for IBranchListEntry with non-personal category", () => {
    const branch: IBranchListEntry = {
      ...createBranch({ category: "release" }),
      displayName: "Release Branch",
    };
    expect(isPersonal(branch)).toBe(false);
  });
});
