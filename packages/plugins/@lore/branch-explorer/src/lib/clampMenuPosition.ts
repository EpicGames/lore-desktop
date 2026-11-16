// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds extends Size {
  left: number;
  top: number;
}

// Bounds carry an origin because the graph pane is offset from the window by
// the host chrome; a menu clamped against bare dimensions would be pushed
// under the toolbar or sidebar rather than kept inside the pane.
export function clampMenuPosition(
  point: Point,
  menu: Size,
  bounds: Bounds
): Point {
  return {
    x: Math.max(
      bounds.left,
      Math.min(point.x, bounds.left + bounds.width - menu.width)
    ),
    y: Math.max(
      bounds.top,
      Math.min(point.y, bounds.top + bounds.height - menu.height)
    ),
  };
}
