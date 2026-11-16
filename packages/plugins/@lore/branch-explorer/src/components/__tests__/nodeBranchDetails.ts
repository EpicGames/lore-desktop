// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

// Fixtures come from the visualizer's own producer so they cannot claim fields
// it does not send. getNodeBranchDetails is not on the package's public
// surface, so the source is imported directly.
import { getNodeBranchDetails } from "../../../../../../branch-visualizer/src/utils/getNodeBranchDetails";

import type { IBranchListEntry } from "../../../../../../branch-visualizer/src/state/selectors/selectBranches";
import type { NodeClickContext } from "@lore-vcs/branch-visualizer";

type NodeBranchDetailsInput = Parameters<typeof getNodeBranchDetails>[0];

export type NodeScenario = Partial<Omit<NodeBranchDetailsInput, "branch">> & {
  readonly branchCategory?: IBranchListEntry["category"];
  readonly branchKnown?: boolean;
};

const makeBranch = (
  id: string,
  category: IBranchListEntry["category"]
): IBranchListEntry => ({
  id,
  location: LoreBranchLocation.LOCAL,
  name: id,
  displayName: id,
  category,
  latest: "",
  stack: [],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: false,
});

// Default: an unsynced revision on the checked-out branch "main".
export function nodeBranchDetails({
  branchCategory = "default",
  branchKnown = true,
  ...overrides
}: NodeScenario = {}): NodeClickContext["branchDetails"] {
  const input: Omit<NodeBranchDetailsInput, "branch"> = {
    nodeId: "hash-1",
    nodeBranchId: "main",
    currentBranchId: "main",
    trackedBranchId: "main",
    currentRevisionId: "hash-0",
    isRevealedArchived: false,
    rewoundRevisionId: null,
    ...overrides,
  };
  return getNodeBranchDetails({
    ...input,
    branch: branchKnown
      ? makeBranch(input.nodeBranchId, branchCategory)
      : undefined,
  });
}

// A personal branch is checked out and "main", where the node sits, is its
// effective synced branch.
export const TRACKED_NODE: NodeScenario = {
  currentBranchId: "personal-alice",
  trackedBranchId: "main",
};
