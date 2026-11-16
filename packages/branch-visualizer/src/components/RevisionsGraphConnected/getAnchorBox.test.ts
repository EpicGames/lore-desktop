// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getAnchorBox } from "./getAnchorBox";

import type { ITooltipRect } from "./getAnchorBox";

const ICON_LEFT = 400;
const ICON_WIDTH = 16;
const ICON_HEIGHT = 24;
const CURSOR_X = 120;
const CURSOR_Y = 30;
const POINT_SIZE = 1;

const iconRectAt = (top: number): ITooltipRect => ({
  left: ICON_LEFT,
  top,
  width: ICON_WIDTH,
  bottom: top + ICON_HEIGHT,
});

describe("getAnchorBox", () => {
  it("spans the full hovered rect", () => {
    const box = getAnchorBox({
      content: ["one", "two"],
      type: "rect",
      rect: iconRectAt(50),
    });

    expect(box.left).toBe(ICON_LEFT);
    expect(box.top).toBe(50);
    expect(box.width).toBe(ICON_WIDTH);
    expect(box.height).toBe(ICON_HEIGHT);
  });

  it("spans the full rect at every vertical position", () => {
    [0, 40, 50, 60, 500].forEach((top) => {
      const box = getAnchorBox({
        content: ["one", "two"],
        type: "rect",
        rect: iconRectAt(top),
      });

      expect(box.top).toBe(top);
      expect(box.height).toBe(ICON_HEIGHT);
    });
  });

  it("uses a point anchor at the cursor for edge tooltips", () => {
    const box = getAnchorBox({
      content: "main",
      type: "position",
      position: { x: CURSOR_X, y: CURSOR_Y },
    });

    expect(box.left).toBe(CURSOR_X);
    expect(box.top).toBe(CURSOR_Y);
    expect(box.width).toBe(POINT_SIZE);
    expect(box.height).toBe(POINT_SIZE);
  });
});
