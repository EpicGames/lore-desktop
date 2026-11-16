// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { computeBranchRelationship } from "./computeBranchRelationship";
import { isPersonal } from "./isPersonal";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type { NodeClickContext } from "../types/contextMenu";

type NodeBranchDetailsInput = {
  nodeId: string;
  nodeBranchId: string;
  branch: IBranchListEntry | undefined;
  currentBranchId: string | null;
  trackedBranchId: string | null;
  currentRevisionId: string | null;
  isRevealedArchived: boolean;
  rewoundRevisionId: string | null;
};

export const getNodeBranchDetails = ({
  nodeId,
  nodeBranchId,
  branch,
  currentBranchId,
  trackedBranchId,
  currentRevisionId,
  isRevealedArchived,
  rewoundRevisionId,
}: NodeBranchDetailsInput): NodeClickContext["branchDetails"] => {
  const { isCurrentBranch, isTrackedBranch } = computeBranchRelationship(
    nodeBranchId,
    currentBranchId,
    trackedBranchId
  );
  return {
    isPersonalBranch: !!branch && isPersonal(branch),
    isCurrentBranch: !!branch && isCurrentBranch,
    isTrackedBranch: !!branch && isTrackedBranch,
    isSyncedRevision: !!branch && currentRevisionId === nodeId,
    isRevealedArchived,
    isRewoundRevision: nodeId === rewoundRevisionId,
  };
};
