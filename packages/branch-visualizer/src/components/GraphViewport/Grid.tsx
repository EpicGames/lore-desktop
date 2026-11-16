// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useMemo } from "react";

interface IGridProps {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export const Grid = ({
  width,
  height,
  scale,
  offsetX,
  offsetY,
}: IGridProps) => {
  const gridConfig = useMemo(() => {
    const gridSize = 12; // 12px at scale=1
    const majorGridMultiplier = 8; // N of gridSize cells in a bigger more prominent grid
    const scaledGridSize = gridSize * scale;
    const scaledMajorGridSize = scaledGridSize * majorGridMultiplier;
    const showMinorGrid = scale >= 1; // Hide the dense minor grid at smaller zoom levels

    // To sync pattern with the pan position, calculate the pattern offset; from 0 to scaled (major) grid size
    const minorPatternX = offsetX % scaledGridSize;
    const minorPatternY = offsetY % scaledGridSize;
    const majorPatternX = offsetX % scaledMajorGridSize;
    const majorPatternY = offsetY % scaledMajorGridSize;

    return {
      scaledGridSize,
      scaledMajorGridSize,
      showMinorGrid,
      minorPatternX,
      minorPatternY,
      majorPatternX,
      majorPatternY,
    };
  }, [scale, offsetX, offsetY]);

  const {
    scaledGridSize,
    scaledMajorGridSize,
    showMinorGrid,
    minorPatternX,
    minorPatternY,
    majorPatternX,
    majorPatternY,
  } = gridConfig;

  return (
    <g data-graph-background="">
      <defs>
        {showMinorGrid && (
          <pattern
            id="minor-grid"
            width={scaledGridSize}
            height={scaledGridSize}
            patternUnits="userSpaceOnUse"
            x={minorPatternX}
            y={minorPatternY}
          >
            <rect
              width={scaledGridSize}
              height={scaledGridSize}
              fill="none"
              stroke="#1D1D1D"
              strokeWidth="1"
            />
          </pattern>
        )}
        <pattern
          id="major-grid"
          width={scaledMajorGridSize}
          height={scaledMajorGridSize}
          patternUnits="userSpaceOnUse"
          x={majorPatternX}
          y={majorPatternY}
        >
          <rect
            width={scaledMajorGridSize}
            height={scaledMajorGridSize}
            fill="none"
            stroke="#1D1D1D"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      {showMinorGrid && (
        <rect width={width} height={height} fill="url(#minor-grid)" />
      )}
      <rect width={width} height={height} fill="url(#major-grid)" />
    </g>
  );
};
