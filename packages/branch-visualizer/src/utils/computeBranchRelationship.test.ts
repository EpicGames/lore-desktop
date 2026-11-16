// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { computeBranchRelationship } from "./computeBranchRelationship";

describe("computeBranchRelationship", () => {
  it("marks the checked-out branch as current, not tracked", () => {
    expect(computeBranchRelationship("main", "main", "main")).toEqual({
      isCurrentBranch: true,
      isTrackedBranch: false,
    });
  });

  it("marks the tracked branch as tracked when it is not the current branch", () => {
    expect(computeBranchRelationship("main", "personal-alice", "main")).toEqual(
      { isCurrentBranch: false, isTrackedBranch: true }
    );
  });

  it("marks an unrelated branch as neither current nor tracked", () => {
    expect(
      computeBranchRelationship("other", "personal-alice", "main")
    ).toEqual({ isCurrentBranch: false, isTrackedBranch: false });
  });

  it("treats a null tracked branch id as never tracked", () => {
    expect(computeBranchRelationship("main", "personal-alice", null)).toEqual({
      isCurrentBranch: false,
      isTrackedBranch: false,
    });
  });
});
