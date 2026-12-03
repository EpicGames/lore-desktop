// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { startOfDay } from "date-fns";

import { GraphNodeType } from "../../types/types";

import type {
  IBranchLabelNode,
  IRevisionNode,
  TGraphNode,
} from "../../types/types";

export interface IDayGroup {
  dayMs: number;
  minX: number;
  maxX: number;
}

export const groupNodesByDay = (
  nodes: Record<string, TGraphNode>
): IDayGroup[] => {
  const revisionNodes: IRevisionNode[] = [];
  const labelNodes: IBranchLabelNode[] = [];
  for (const node of Object.values(nodes)) {
    if (node.type === GraphNodeType.REVISION) {
      revisionNodes.push(node);
    } else {
      labelNodes.push(node);
    }
  }
  if (revisionNodes.length === 0) {
    return [];
  }

  const groups = new Map<number, IDayGroup>();
  const dayMsByRevisionId = new Map<string, number>();
  for (const node of revisionNodes) {
    const timestamp = node.revision.metadata.timestamp;
    // Formatting an invalid Date throws inside Intl, taking the graph with it.
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      continue;
    }
    const dayMs = startOfDay(new Date(timestamp)).getTime();
    dayMsByRevisionId.set(node.id, dayMs);
    const group = groups.get(dayMs);
    if (group) {
      group.minX = Math.min(group.minX, node.x);
      group.maxX = Math.max(group.maxX, node.x);
    } else {
      groups.set(dayMs, { dayMs, minX: node.x, maxX: node.x });
    }
  }

  const newestDayMs = Math.max(...groups.keys());
  const byAscendingX = [...revisionNodes].sort((a, b) => a.x - b.x);
  for (const label of labelNodes) {
    let low = 0;
    let high = byAscendingX.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (byAscendingX[mid].x < label.x) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    let group: IDayGroup | undefined;
    for (let i = low; i < byAscendingX.length && !group; i += 1) {
      const dayMs = dayMsByRevisionId.get(byAscendingX[i].id);
      group = dayMs === undefined ? undefined : groups.get(dayMs);
    }
    if (!group) {
      const created = label.branchCreated;
      if (
        created === undefined ||
        !Number.isFinite(created) ||
        created <= 0 ||
        startOfDay(new Date(created)).getTime() !== newestDayMs
      ) {
        continue;
      }
      group = groups.get(newestDayMs);
    }
    if (!group) {
      continue;
    }
    group.minX = Math.min(group.minX, label.x);
    group.maxX = Math.max(group.maxX, label.x);
  }

  return [...groups.values()].sort((a, b) => b.dayMs - a.dayMs);
};
