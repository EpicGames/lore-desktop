// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { parseLoreEventJSON } from "@lore-vcs/sdk/types/events";

import type { IRevisionData } from "../state/slices/revisionsSlice";
import type { IResolvedUser } from "../state/slices/usersSlice";
import type { CurveShape } from "../utils/graph/edgePath";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

export type LoreEventRaw = {
  tag: string;
  args: string;
};

export type LoreCallbackPayload = {
  event: LoreEvent;
  commandId: string;
  commandName: "lore:event";
};

export type CallbackPayloadRaw = {
  event: string;
  id: string;
  commandName: string;
};

export type PlatformCallbackPayload = {
  event: string;
  commandId: string;
  commandName: "platform:event";
};

export type IpcCallbackPayload = LoreCallbackPayload | PlatformCallbackPayload;

export function isLoreEvent(
  payload: IpcCallbackPayload
): payload is LoreCallbackPayload {
  return payload.commandName === "lore:event";
}

export function isPlatformEvent(
  payload: IpcCallbackPayload
): payload is PlatformCallbackPayload {
  return payload.commandName === "platform:event";
}

export interface IIpcProvider {
  send(commandId: string, commandName: string, commandArgs?: unknown): void;
  on(cb: (payload: IpcCallbackPayload) => void): void;
}

export enum GraphNodeType {
  REVISION = "revision",
  BRANCH_LABEL = "branch-label",
}

export interface IRevisionNode {
  id: string;
  type: GraphNodeType.REVISION;
  revision: IRevisionData;
  isBranchingPoint: boolean;
  isMergingPoint: boolean;
  x: number;
  y: number;
  lane: number;
  branchId: string;
}

export interface IBranchLabelNode {
  id: string;
  type: GraphNodeType.BRANCH_LABEL;
  x: number;
  y: number;
  lane: number;
  branchId: string;
  branchName: string;
  branchCreated?: number;
}

export type TGraphNode = IRevisionNode | IBranchLabelNode;

export interface IGraphEdge {
  from: string;
  to: string;
  fromLane: number;
  toLane: number;
  shape: CurveShape;
  // Set when the edge is a merge/sync, not a branch-out. `shape` is geometry.
  isMergeEdge?: boolean;
  // Non-empty when the walk skipped archived branches (parent-to-descendant order).
  chain?: string[];
}

export interface IArchiveIcon {
  branchIds: string[];
  branchPointRevisionId: string;
  x: number;
  y: number;
  showSyncedDot: boolean;
}

export interface IGraphLayout {
  nodes: Map<string, TGraphNode>;
  edges: IGraphEdge[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
}

export interface ILabelPlacement {
  branchId: string;
  branchName: string;
  x: number;
  y: number;
  maxWidth: number;
}

export enum BranchCategory {
  PERSONAL = "personal",
}

export enum LoreLocation {
  REMOTE = "remote",
  LOCAL = "local",
}

export interface ILoreUsersData {
  [userId: string]: IResolvedUser;
}

export interface IViewportDimensions {
  width: number;
  height: number;
}

export { type LoreEvent, parseLoreEventJSON };
