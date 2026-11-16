// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { resolveEdgeAppearance } from "./edgeAppearance";
import { resolveLabelAppearance } from "./labelAppearance";
import { resolveNodeAppearance } from "./nodeAppearance";
import { GraphNodeType } from "../../../types/types";

import type { TGraphNode } from "../../../types/types";
import type { IRenderEdge, IRenderLabelPlacement } from "../renderTypes";
import type { IEdgeAppearance, IEdgeAppearanceContext } from "./edgeAppearance";
import type {
  ILabelAppearance,
  ILabelAppearanceContext,
} from "./labelAppearance";
import type { INodeAppearance, INodeAppearanceContext } from "./nodeAppearance";

export type IAppearanceContext = IEdgeAppearanceContext &
  INodeAppearanceContext &
  ILabelAppearanceContext;

export type IAppearance = IEdgeAppearance | INodeAppearance | ILabelAppearance;

export type TAppearanceKind = "edge" | "node" | "label";

export interface IAppearanceLayout {
  nodes: Record<string, TGraphNode>;
  edgesById: Record<string, IRenderEdge>;
  labelsByKey: Record<string, IRenderLabelPlacement>;
}

export interface IAppearanceCache {
  get(kind: "edge", id: string): IEdgeAppearance | null;
  get(kind: "node", id: string): INodeAppearance | ILabelAppearance | null;
  get(kind: "label", id: string): ILabelAppearance | null;
}

type IAppearanceEntries = Record<
  TAppearanceKind,
  Record<string, IAppearance | null>
>;

export const labelKey = (label: IRenderLabelPlacement): string =>
  `${label.branchId}:${label.leftNodeId}`;

export const createAppearanceCache = (
  layout: IAppearanceLayout,
  ctx: IAppearanceContext
): IAppearanceCache => {
  const entries: IAppearanceEntries = {
    edge: Object.create(null),
    node: Object.create(null),
    label: Object.create(null),
  };

  const compute = (kind: TAppearanceKind, id: string): IAppearance | null => {
    if (kind === "edge") {
      const edge = layout.edgesById[id];
      if (!edge) return null;
      const fromNode = layout.nodes[edge.from];
      const toNode = layout.nodes[edge.to];
      if (!fromNode || !toNode) return null;
      return resolveEdgeAppearance(edge, fromNode, toNode, ctx);
    }
    if (kind === "node") {
      const node = layout.nodes[id];
      if (!node) return null;
      return node.type === GraphNodeType.REVISION
        ? resolveNodeAppearance(node, ctx)
        : resolveLabelAppearance(node, ctx, "permanent");
    }
    const label = layout.labelsByKey[id];
    return label ? resolveLabelAppearance(label, ctx, "floating") : null;
  };

  const resolve = (kind: TAppearanceKind, id: string): IAppearance | null => {
    const store = entries[kind];
    if (id in store) return store[id];
    const value = compute(kind, id);
    store[id] = value;
    return value;
  };

  return { get: resolve as IAppearanceCache["get"] };
};
