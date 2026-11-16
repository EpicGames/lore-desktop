// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { getNodeBranchDetails } from "./getNodeBranchDetails";

import type { IBranchListEntry } from "../state/selectors/selectBranches";

const makeBranch = (
  overrides: Partial<IBranchListEntry> & { id: string }
): IBranchListEntry => ({
  location: LoreBranchLocation.LOCAL,
  name: overrides.id,
  displayName: overrides.id,
  category: "default",
  latest: "",
  stack: [],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: false,
  ...overrides,
});

const baseInput = {
  nodeId: "rev-1",
  nodeBranchId: "main",
  branch: makeBranch({ id: "main" }),
  currentBranchId: "main",
  trackedBranchId: "main",
  currentRevisionId: "rev-1",
  isRevealedArchived: false,
  rewoundRevisionId: null,
};

// A personal branch is checked out and main is its effective synced branch.
const onPersonalBranch = {
  ...baseInput,
  currentBranchId: "personal-alice",
  currentRevisionId: "rev-9",
};

describe("getNodeBranchDetails", () => {
  it("flags the synced revision on the current branch", () => {
    expect(getNodeBranchDetails(baseInput)).toEqual({
      isPersonalBranch: false,
      isCurrentBranch: true,
      isTrackedBranch: false,
      isSyncedRevision: true,
      isRevealedArchived: false,
      isRewoundRevision: false,
    });
  });

  it("reports false for branch-derived flags when the branch is unknown", () => {
    expect(getNodeBranchDetails({ ...baseInput, branch: undefined })).toEqual({
      isPersonalBranch: false,
      isCurrentBranch: false,
      isTrackedBranch: false,
      isSyncedRevision: false,
      isRevealedArchived: false,
      isRewoundRevision: false,
    });
  });

  it("flags a node on the tracked branch when it is not the current branch", () => {
    const result = getNodeBranchDetails(onPersonalBranch);
    expect(result.isTrackedBranch).toBe(true);
    expect(result.isCurrentBranch).toBe(false);
  });

  it("does not flag a node on the current branch as tracked", () => {
    const result = getNodeBranchDetails({
      ...onPersonalBranch,
      nodeBranchId: "personal-alice",
      branch: makeBranch({ id: "personal-alice", category: "personal" }),
    });
    expect(result.isTrackedBranch).toBe(false);
    expect(result.isCurrentBranch).toBe(true);
  });

  it("does not flag a node on an unrelated branch as tracked", () => {
    const result = getNodeBranchDetails({
      ...onPersonalBranch,
      nodeBranchId: "feature",
      branch: makeBranch({ id: "feature" }),
    });
    expect(result.isTrackedBranch).toBe(false);
    expect(result.isCurrentBranch).toBe(false);
  });

  it("does not flag a tracked node whose branch is unknown", () => {
    expect(
      getNodeBranchDetails({ ...onPersonalBranch, branch: undefined })
        .isTrackedBranch
    ).toBe(false);
  });

  it("flags personal branches", () => {
    const result = getNodeBranchDetails({
      ...baseInput,
      branch: makeBranch({ id: "main", category: "personal" }),
    });
    expect(result.isPersonalBranch).toBe(true);
  });

  it("passes through isRevealedArchived", () => {
    const result = getNodeBranchDetails({
      ...baseInput,
      isRevealedArchived: true,
    });
    expect(result.isRevealedArchived).toBe(true);
  });

  it("flags the rewound revision", () => {
    const result = getNodeBranchDetails({
      ...baseInput,
      rewoundRevisionId: "rev-1",
    });
    expect(result.isRewoundRevision).toBe(true);
  });

  it("does not flag other revisions", () => {
    const result = getNodeBranchDetails({
      ...baseInput,
      rewoundRevisionId: "rev-2",
    });
    expect(result.isRewoundRevision).toBe(false);
  });

  it("does not flag anything when not rewound", () => {
    expect(getNodeBranchDetails(baseInput).isRewoundRevision).toBe(false);
  });
});
