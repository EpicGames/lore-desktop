// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "../../isPersonal";
import {
  CURRENT_PERSONAL_BRANCH_NODE_RADIUS,
  NODE_RADIUS,
  PERSONAL_BRANCH_NODE_RADIUS,
} from "../constants";

import type { IBranchListEntry } from "../../../state/selectors/selectBranches";
import type { IResolvedUser } from "../../../state/slices/usersSlice";
import type { IRevisionNode } from "../../../types/types";
import type { HexColor } from "../getColorFromString";

export interface INodeAppearanceContext {
  branchesWithColorById: Record<
    string,
    { branch: IBranchListEntry; color: HexColor }
  >;
  otherUsersPersonalBranchIds: Record<string, true>;
  trackedBranchId: string | null;
  currentBranchId: string | null;
  viewedBranchId: string | null;
  currentUserId: string | null;
  currentRevisionId: string | null;
  rewoundRevisionId: string | null;
  pushedRevisionsMap: Record<string, boolean>;
  revisionUserDataById: Record<string, { initial: string; color: HexColor }>;
  revealedArchivedBranchIds: Record<string, true>;
  users: Record<string, IResolvedUser>;
  menuEnabled: boolean;
  selectEnabled: boolean;
  selectedRevisionId: string | null;
}

export interface INodeAppearance {
  color: HexColor;
  radius: number;
  text: string | undefined;
  innerColor: HexColor | undefined;
  isPushed: boolean | undefined;
  showDot: boolean;
  showRewindIcon: boolean;
  interactive: boolean;
  selected: boolean;
  shape: "circle" | "pill";
}

const nodeShape = (
  node: IRevisionNode,
  showRewindIcon: boolean
): "circle" | "pill" =>
  node.isBranchingPoint && node.isMergingPoint && !showRewindIcon
    ? "pill"
    : "circle";

const noneVisible = {
  text: undefined,
  innerColor: undefined,
  isPushed: undefined,
};

export const resolveNodeAppearance = (
  node: IRevisionNode,
  ctx: INodeAppearanceContext
): INodeAppearance | null => {
  const entry = ctx.branchesWithColorById[node.branchId];
  if (!entry) return null;
  const isOnPersonalBranch = isPersonal(entry.branch);
  const baseRadius = isOnPersonalBranch
    ? PERSONAL_BRANCH_NODE_RADIUS
    : NODE_RADIUS;

  if (node.branchId in ctx.otherUsersPersonalBranchIds) {
    return {
      color: entry.color,
      radius: baseRadius,
      ...noneVisible,
      showDot: false,
      showRewindIcon: false,
      interactive: false,
      selected: false,
      shape: nodeShape(node, false),
    };
  }

  const isOnCurrentBranch = ctx.currentBranchId === node.branchId;
  const radius =
    isOnPersonalBranch && isOnCurrentBranch
      ? CURRENT_PERSONAL_BRANCH_NODE_RADIUS
      : baseRadius;
  const isOnTrackedBranch = ctx.trackedBranchId === node.branchId;
  const isOnCurrentPersonalBranch = isOnPersonalBranch && isOnCurrentBranch;
  const userData =
    isOnTrackedBranch ||
    isOnCurrentPersonalBranch ||
    ctx.viewedBranchId === node.branchId
      ? ctx.revisionUserDataById[node.id]
      : undefined;
  const isPushed = isOnCurrentPersonalBranch
    ? ctx.pushedRevisionsMap[node.id]
    : undefined;
  const isRevealedArchived = node.branchId in ctx.revealedArchivedBranchIds;
  const selected = ctx.selectedRevisionId === node.id;
  const showRewindIcon = node.id === ctx.rewoundRevisionId;
  const visible = isRevealedArchived
    ? noneVisible
    : { text: userData?.initial, innerColor: userData?.color, isPushed };

  return {
    color: entry.color,
    radius,
    ...visible,
    text: selected ? ctx.revisionUserDataById[node.id]?.initial : visible.text,
    showDot: ctx.currentRevisionId === node.id,
    showRewindIcon,
    interactive: ctx.menuEnabled || ctx.selectEnabled,
    selected,
    shape: nodeShape(node, showRewindIcon),
  };
};
