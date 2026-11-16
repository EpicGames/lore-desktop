// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { TBranchLayer } from "../../utils/graph/branchStateController";
import type { ICulledGraph } from "../../utils/graph/culling";
import type { IBranchRenderRecord } from "../../utils/graph/renderTypes";

export interface IGroupDescriptor {
  branchId: string;
  laneY: number;
  tracked: boolean;
  current: boolean;
  edgeIds: string[];
  nodeIds: string[];
  labelKeys: string[];
  iconIndices: number[];
}

export type TLayerGroups = Record<TBranchLayer, IGroupDescriptor[]>;

const descriptor = (
  branchId: string,
  laneY: number,
  trackedBranchId: string | null,
  currentBranchId: string | null,
  contents: Partial<
    Pick<IGroupDescriptor, "edgeIds" | "nodeIds" | "labelKeys" | "iconIndices">
  >
): IGroupDescriptor => ({
  branchId,
  laneY,
  tracked: branchId === trackedBranchId,
  current: branchId === currentBranchId,
  edgeIds: [],
  nodeIds: [],
  labelKeys: [],
  iconIndices: [],
  ...contents,
});

export const layerGroups = (
  culled: ICulledGraph,
  records: Record<string, IBranchRenderRecord>,
  trackedBranchId: string | null,
  currentBranchId: string | null
): TLayerGroups => {
  const groups: TLayerGroups = { edges: [], nodes: [], overlays: [] };
  for (const branchId of culled.order) {
    const branch = culled.byBranch[branchId];
    const laneY = records[branchId]?.laneY ?? 0;
    const make = (
      contents: Partial<
        Pick<
          IGroupDescriptor,
          "edgeIds" | "nodeIds" | "labelKeys" | "iconIndices"
        >
      >
    ) =>
      descriptor(branchId, laneY, trackedBranchId, currentBranchId, contents);
    groups.edges.push(make({ edgeIds: branch.edgeIds }));
    groups.nodes.push(
      make({ nodeIds: branch.nodeIds, labelKeys: branch.labelKeys })
    );
    groups.overlays.push(make({ iconIndices: branch.iconIndices }));
  }
  return groups;
};
