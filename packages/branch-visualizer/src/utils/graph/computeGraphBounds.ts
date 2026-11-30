// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { TGraphNode } from "../../types/types";
import type { IGraphBounds } from "../hooks/useViewport";

// A loop, not Math.min(...xs): spreading every node into the arguments throws
// RangeError past about 125,000 nodes in V8.
export function computeGraphBounds(
  nodes: Record<string, TGraphNode>
): IGraphBounds | null {
  let bounds: IGraphBounds | null = null;
  for (const id in nodes) {
    const { x, y } = nodes[id];
    if (!bounds) {
      bounds = { minX: x, maxX: x, minY: y, maxY: y };
      continue;
    }
    if (x < bounds.minX) bounds.minX = x;
    if (x > bounds.maxX) bounds.maxX = x;
    if (y < bounds.minY) bounds.minY = y;
    if (y > bounds.maxY) bounds.maxY = y;
  }
  return bounds;
}
