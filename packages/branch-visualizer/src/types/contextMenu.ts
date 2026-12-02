// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IRevisionNode } from "./types";
import type { IRevisionData } from "../state/slices/revisionsSlice";
import type { IRect } from "../utils/resolveMenuPlacement";

export enum ClickContextType {
  NODE = "node",
  EDGE = "edge",
  BRANCH_LABEL = "branch-label",
}

export type NodeClickContext = {
  type: ClickContextType.NODE;
  node: IRevisionNode;
  revision: IRevisionData;
  displayInfo: {
    branch: {
      id: string;
      name: string;
      color: string;
    };
    author: {
      id: string;
      name: string;
      initial: string;
      avatarColor: string;
    };
  };
  branchDetails: {
    isPersonalBranch: boolean;
    isCurrentBranch: boolean;
    // Optional for consumers built before 1.8.0; absent means false.
    isTrackedBranch?: boolean;
    isSyncedRevision: boolean;
    isRevealedArchived: boolean;
    isRewoundRevision: boolean;
  };
};

export type BranchLabelClickContext = {
  type: ClickContextType.BRANCH_LABEL;
  branchId: string;
  branchName: string;
  isRevealedArchived: boolean;
  isPersonalBranch: boolean;
  isCurrentBranch: boolean;
  isTrackedBranch: boolean;
  isDefaultBranch: boolean;
  isSameEffectiveBranch: boolean;
  hasCurrentUserPendingChanges: boolean;
  isViewedBranch: boolean;
  viewBranch: () => void;
};

export type EdgeClickContext = {
  type: ClickContextType.EDGE;
  branchId: string;
  branchName: string;
  isRevealedArchived: boolean;
  isPersonalBranch: boolean;
  isCurrentBranch: boolean;
  isTrackedBranch: boolean;
  isDefaultBranch: boolean;
  isSameEffectiveBranch: boolean;
  hasCurrentUserPendingChanges: boolean;
  isViewedBranch: boolean;
  viewBranch: () => void;
};

export type ClickContext =
  | NodeClickContext
  | EdgeClickContext
  | BranchLabelClickContext;

export type NodeMenuTrigger = "click" | "hover";

export type MenuRenderFunction = (
  context: ClickContext,
  onClose: () => void
) => React.ReactNode;

export type SwitchBranchRequestHandler = (branchId: string) => void;

export type BranchLabelClickHandler = (branchId: string) => void;

export type SelectedRevision = { branchId: string; revisionId: string | null };

export type RevisionSelectedHandler = (
  selection: SelectedRevision | null
) => void;

export type MenuState = {
  context: ClickContext;
  clientX: number;
  clientY: number;
  anchorRect?: IRect;
  content: React.ReactNode;
};
