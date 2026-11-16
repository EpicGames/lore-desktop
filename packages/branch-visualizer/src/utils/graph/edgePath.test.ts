// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { S_SHAPE_Y_OFFSET, SCALED_CURVE_RADIUS } from "./constants";
import {
  buildEdgePath,
  CurveShape,
  relativeEdgePath,
  toCssPath,
} from "./edgePath";

const R = SCALED_CURVE_RADIUS;
const OFF = S_SHAPE_Y_OFFSET;

const point = (x: number, y: number, lane: number) => ({ x, y, lane });

describe("edgePath", () => {
  const sameLane = [point(0, 0, 0), point(40, 0, 0)] as const;
  const branchOut = [point(80, 48, 1), point(0, 0, 0)] as const;
  const merge = [point(120, 0, 0), point(40, 48, 1)] as const;
  const sMerge = [point(120, 96, 2), point(40, 0, 0)] as const;

  it("paths contain no newline, relativeEdgePath equals the absolute path translated by -laneY, toCssPath wraps in path()", () => {
    expect(buildEdgePath(sameLane[0], sameLane[1], CurveShape.L_SHAPE)).toBe(
      "M 0,0 L 40,0"
    );
    expect(buildEdgePath(branchOut[0], branchOut[1], CurveShape.L_SHAPE)).toBe(
      `M 80 48 L ${0 + R} 48 Q 0 48 0 ${48 - R} L 0 0`
    );
    expect(buildEdgePath(merge[0], merge[1], CurveShape.L_SHAPE)).toBe(
      `M 120 0 L 120 ${48 - R} Q 120 48 ${120 - R} 48 L 40 48`
    );
    expect(buildEdgePath(sMerge[0], sMerge[1], CurveShape.S_SHAPE)).toBe(
      `M 120 96 V ${96 - OFF + R} A ${-R} ${-R} 0 0 0 ${120 - R} ${96 - OFF} H ${40 + R} A ${-R} ${-R} 0 0 1 40 ${96 - OFF - R} V 0`
    );

    for (const [from, to, shape] of [
      [...sameLane, CurveShape.L_SHAPE],
      [...branchOut, CurveShape.L_SHAPE],
      [...merge, CurveShape.L_SHAPE],
      [...sMerge, CurveShape.S_SHAPE],
    ] as const) {
      expect(buildEdgePath(from, to, shape)).not.toMatch(/\n/);
      expect(relativeEdgePath(from, to, shape, 48)).not.toMatch(/\n/);
      expect(relativeEdgePath(from, to, shape, 48)).toBe(
        buildEdgePath(
          { ...from, y: from.y - 48 },
          { ...to, y: to.y - 48 },
          shape
        )
      );
    }
    expect(
      relativeEdgePath(branchOut[0], branchOut[1], CurveShape.L_SHAPE, 48)
    ).toBe(`M 80 0 L ${0 + R} 0 Q 0 0 0 ${0 - R} L 0 -48`);
    expect(
      relativeEdgePath(sameLane[0], sameLane[1], CurveShape.L_SHAPE, 0)
    ).toBe("M 0,0 L 40,0");

    expect(toCssPath("M 0,0 L 40,0")).toBe('path("M 0,0 L 40,0")');
  });
});
