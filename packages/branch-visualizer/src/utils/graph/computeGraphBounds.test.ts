// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { computeGraphBounds } from "./computeGraphBounds";

import type { TGraphNode } from "../../types/types";

const nodesAt = (points: [number, number][]): Record<string, TGraphNode> => {
  const nodes: Record<string, TGraphNode> = {};
  points.forEach(([x, y], i) => {
    nodes[`n${i}`] = { x, y } as TGraphNode;
  });
  return nodes;
};

describe("computeGraphBounds", () => {
  it("returns null for an empty graph", () => {
    expect(computeGraphBounds({})).toBeNull();
  });

  it("returns the extremes on each axis", () => {
    expect(
      computeGraphBounds(
        nodesAt([
          [10, -5],
          [-20, 30],
          [40, 0],
        ])
      )
    ).toEqual({ minX: -20, maxX: 40, minY: -5, maxY: 30 });
  });

  it("handles more nodes than V8 allows as spread arguments", () => {
    const count = 200_000;
    const points: [number, number][] = [];
    for (let i = 0; i < count; i++) points.push([i, 1 - i]);
    expect(computeGraphBounds(nodesAt(points))).toEqual({
      minX: 0,
      maxX: count - 1,
      minY: 2 - count,
      maxY: 1,
    });
  });
});
