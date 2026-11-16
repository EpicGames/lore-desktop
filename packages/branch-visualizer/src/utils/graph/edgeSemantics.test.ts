// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { CurveShape } from "./edgePath";
import { isSyncIntoPersonalBranchEdge } from "./edgeSemantics";
import { BranchCategory } from "../../types/types";

import type { IBranchListEntry } from "../../state/selectors/selectBranches";
import type { IGraphEdge } from "../../types/types";

const edge = (isMergeEdge?: boolean): IGraphEdge => ({
  from: "child",
  to: "parent",
  fromLane: 0,
  toLane: 0,
  shape: CurveShape.L_SHAPE,
  ...(isMergeEdge ? { isMergeEdge: true } : {}),
});

const branch = (
  id: string,
  category: string,
  tracks?: string
): IBranchListEntry => ({
  id,
  name: id,
  displayName: id,
  category,
  location: LoreBranchLocation.LOCAL,
  latest: "",
  stack: tracks ? [{ branch: tracks, revision: "r0" }] : [],
  creator: "u1",
  created: 1,
  isCurrent: false,
  archived: false,
});

describe("isSyncIntoPersonalBranchEdge", () => {
  const personal = branch("p1", BranchCategory.PERSONAL, "main");
  const main = branch("main", "regular");
  const feature = branch("feature", "regular");

  it("matches a personal branch merging back into the branch it tracks", () => {
    expect(isSyncIntoPersonalBranchEdge(edge(true), personal, main)).toBe(true);
  });

  // Regression: gating on isMergeEdge suppressed this edge's tooltip,
  // and with it the archived-branch name list that identifies grey connectors.
  it("does not match a regular branch merged into the default branch", () => {
    expect(isSyncIntoPersonalBranchEdge(edge(true), feature, main)).toBe(false);
  });

  it("does not match a personal branch merging into a branch it does not track", () => {
    expect(isSyncIntoPersonalBranchEdge(edge(true), personal, feature)).toBe(
      false
    );
  });

  it("does not match a branch-out", () => {
    expect(isSyncIntoPersonalBranchEdge(edge(), personal, main)).toBe(false);
  });

  it("does not match when a branch has not loaded", () => {
    expect(isSyncIntoPersonalBranchEdge(edge(true), personal, undefined)).toBe(
      false
    );
  });
});
