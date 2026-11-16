// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const MENU_BOUNDARY_MARGIN = 8;
export const ANCHOR_RECT_GAP = 8;

export interface IRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface IPoint {
  x: number;
  y: number;
}

export interface ISize {
  width: number;
  height: number;
}

export interface IMenuPlacement {
  left: number;
  top: number;
  maxWidth: number | null;
  maxHeight: number | null;
}

interface IResolveMenuPlacementArgs {
  anchor: IPoint;
  anchorRect?: IRect;
  menu: ISize;
  boundary: IRect;
  margin?: number;
}

interface IAxisPlacement {
  position: number;
  maxExtent: number | null;
}

interface IUsableRange {
  start: number;
  end: number;
}

const usableRange = (
  boundaryStart: number,
  boundaryExtent: number,
  margin: number
): IUsableRange => ({
  start: boundaryStart + margin,
  end: boundaryStart + boundaryExtent - margin,
});

const oversized = (
  menuExtent: number,
  range: IUsableRange
): IAxisPlacement | null =>
  menuExtent > range.end - range.start
    ? { position: range.start, maxExtent: range.end - range.start }
    : null;

const clampToRange = (
  position: number,
  menuExtent: number,
  range: IUsableRange
): number => Math.min(Math.max(position, range.start), range.end - menuExtent);

const resolveAxis = (
  anchorPos: number,
  menuExtent: number,
  boundaryStart: number,
  boundaryExtent: number,
  margin: number
): IAxisPlacement => {
  const range = usableRange(boundaryStart, boundaryExtent, margin);
  const capped = oversized(menuExtent, range);
  if (capped) return capped;

  if (anchorPos >= range.start && anchorPos + menuExtent <= range.end) {
    return { position: anchorPos, maxExtent: null };
  }

  const reversePos = anchorPos - menuExtent;
  if (reversePos >= range.start && reversePos + menuExtent <= range.end) {
    return { position: reversePos, maxExtent: null };
  }

  return {
    position: clampToRange(anchorPos, menuExtent, range),
    maxExtent: null,
  };
};

const resolveCenteredAxis = (
  anchorStart: number,
  anchorExtent: number,
  menuExtent: number,
  boundaryStart: number,
  boundaryExtent: number,
  margin: number
): IAxisPlacement => {
  const range = usableRange(boundaryStart, boundaryExtent, margin);
  const capped = oversized(menuExtent, range);
  if (capped) return capped;
  const centered = anchorStart + (anchorExtent - menuExtent) / 2;
  return {
    position: clampToRange(centered, menuExtent, range),
    maxExtent: null,
  };
};

const resolveStackedAxis = (
  anchorStart: number,
  anchorExtent: number,
  menuExtent: number,
  boundaryStart: number,
  boundaryExtent: number,
  margin: number
): IAxisPlacement => {
  const range = usableRange(boundaryStart, boundaryExtent, margin);
  const capped = oversized(menuExtent, range);
  if (capped) return capped;
  const before = anchorStart - ANCHOR_RECT_GAP - menuExtent;
  if (before >= range.start) return { position: before, maxExtent: null };
  const after = anchorStart + anchorExtent + ANCHOR_RECT_GAP;
  if (after + menuExtent <= range.end) {
    return { position: after, maxExtent: null };
  }
  return {
    position: clampToRange(before, menuExtent, range),
    maxExtent: null,
  };
};

export const resolveMenuPlacement = ({
  anchor,
  anchorRect,
  menu,
  boundary,
  margin = MENU_BOUNDARY_MARGIN,
}: IResolveMenuPlacementArgs): IMenuPlacement => {
  const x = anchorRect
    ? resolveCenteredAxis(
        anchorRect.left,
        anchorRect.width,
        menu.width,
        boundary.left,
        boundary.width,
        margin
      )
    : resolveAxis(anchor.x, menu.width, boundary.left, boundary.width, margin);
  const y = anchorRect
    ? resolveStackedAxis(
        anchorRect.top,
        anchorRect.height,
        menu.height,
        boundary.top,
        boundary.height,
        margin
      )
    : resolveAxis(anchor.y, menu.height, boundary.top, boundary.height, margin);

  return {
    left: x.position,
    top: y.position,
    maxWidth: x.maxExtent,
    maxHeight: y.maxExtent,
  };
};
