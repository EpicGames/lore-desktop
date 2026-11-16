// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { hasCurrentUserPendingChanges } from "./hasCurrentUserPendingChanges";
import { BranchCategory } from "../types/types";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { ICurrentUser } from "../state/selectors/selectUsers";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const createBranch = (
  overrides: Partial<LoreBranchListEntryEventData> = {}
): IBranchListEntry => ({
  id: "branch-1",
  name: "feature-x",
  category: "",
  latest: "rev-1",
  stack: [],
  creator: "user-1",
  created: 1000,
  isCurrent: false,
  location: LoreBranchLocation.LOCAL,
  archived: false,
  displayName: "feature-x",
  ...overrides,
});

const currentUser: ICurrentUser = { id: "user-1", name: "User One" };

describe("hasCurrentUserPendingChanges", () => {
  it("returns false when currentUser is null", () => {
    const personal = createBranch({
      id: "personal-1",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(hasCurrentUserPendingChanges("target", [personal], null)).toBe(
      false
    );
  });

  it("returns false when branches list is empty", () => {
    expect(hasCurrentUserPendingChanges("target", [], currentUser)).toBe(false);
  });

  it("returns false when target has no personal children", () => {
    const other = createBranch({
      id: "other",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(hasCurrentUserPendingChanges("target", [other], currentUser)).toBe(
      false
    );
  });

  it("returns false when personal child belongs to a different user", () => {
    const personal = createBranch({
      id: "personal-2",
      category: BranchCategory.PERSONAL,
      creator: "user-2",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [personal], currentUser)
    ).toBe(false);
  });

  it("returns false when personal child of current user tracks a different branch", () => {
    const personal = createBranch({
      id: "personal-3",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      stack: [{ branch: "other-target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [personal], currentUser)
    ).toBe(false);
  });

  it("returns false when a non-personal branch of the current user tracks the target", () => {
    const nonPersonal = createBranch({
      id: "np-1",
      category: "",
      creator: "user-1",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [nonPersonal], currentUser)
    ).toBe(false);
  });

  it("returns true when personal child of current user tracks the target", () => {
    const personal = createBranch({
      id: "personal-4",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [personal], currentUser)
    ).toBe(true);
  });

  it("returns true when the personal child is at its fork point with no new revisions", () => {
    const personal = createBranch({
      id: "personal-5",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      latest: "r0",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [personal], currentUser)
    ).toBe(true);
  });

  it("returns true when there are multiple children and only one qualifies", () => {
    const others = createBranch({
      id: "personal-other",
      category: BranchCategory.PERSONAL,
      creator: "user-2",
      stack: [{ branch: "target", revision: "r0" }],
    });
    const mine = createBranch({
      id: "personal-mine",
      category: BranchCategory.PERSONAL,
      creator: "user-1",
      stack: [{ branch: "target", revision: "r0" }],
    });
    expect(
      hasCurrentUserPendingChanges("target", [others, mine], currentUser)
    ).toBe(true);
  });
});
