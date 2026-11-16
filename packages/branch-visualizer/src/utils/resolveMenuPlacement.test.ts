// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  ANCHOR_RECT_GAP,
  MENU_BOUNDARY_MARGIN,
  resolveMenuPlacement,
} from "./resolveMenuPlacement";

import type { IRect } from "./resolveMenuPlacement";

const VIEWPORT: IRect = { left: 0, top: 0, width: 1000, height: 800 };

describe("resolveMenuPlacement", () => {
  it("prefers down-right of the anchor when the menu fits forward on both axes", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 100, y: 100 },
      menu: { width: 200, height: 150 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result).toEqual({
      left: 100,
      top: 100,
      maxWidth: null,
      maxHeight: null,
    });
  });

  it("flips to the left when the preferred right side overflows the boundary", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 950, y: 100 },
      menu: { width: 200, height: 150 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.left).toBe(750);
    expect(result.maxWidth).toBeNull();
    expect(result.top).toBe(100);
    expect(result.maxHeight).toBeNull();
  });

  it("flips upward when the preferred downward side overflows the boundary", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 100, y: 750 },
      menu: { width: 200, height: 150 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.top).toBe(600);
    expect(result.maxHeight).toBeNull();
    expect(result.left).toBe(100);
    expect(result.maxWidth).toBeNull();
  });

  it("shifts horizontally by exactly the overflow when neither side fits the x axis", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 150, y: 100 },
      menu: { width: 200, height: 150 },
      boundary: { left: 0, top: 0, width: 300, height: 800 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.left).toBe(92);
    expect(result.maxWidth).toBeNull();
  });

  it("shifts vertically by exactly the overflow when neither side fits the y axis", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 100, y: 150 },
      menu: { width: 200, height: 150 },
      boundary: { left: 0, top: 0, width: 1000, height: 250 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.top).toBe(92);
    expect(result.maxHeight).toBeNull();
  });

  it("flips both axes at once for a corner click", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 950, y: 750 },
      menu: { width: 200, height: 150 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result).toEqual({
      left: 750,
      top: 600,
      maxWidth: null,
      maxHeight: null,
    });
  });

  it("places the menu inside a boundary rect offset from the viewport origin", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 600, y: 400 },
      menu: { width: 200, height: 150 },
      boundary: { left: 500, top: 300, width: 1000, height: 800 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result).toEqual({
      left: 600,
      top: 400,
      maxWidth: null,
      maxHeight: null,
    });
  });

  it("flips against the far edge of an offset boundary, not the viewport origin", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 850, y: 400 },
      menu: { width: 200, height: 150 },
      boundary: { left: 500, top: 300, width: 400, height: 800 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.left).toBe(650);
    expect(result.maxWidth).toBeNull();
  });

  it("pins to the boundary start and caps the extent when the menu is larger than the boundary minus margins, on both axes", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 50, y: 50 },
      menu: { width: 200, height: 200 },
      boundary: { left: 0, top: 0, width: 100, height: 100 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result).toEqual({ left: 8, top: 8, maxWidth: 84, maxHeight: 84 });
  });

  it("respects the margin on the near edge for a preferred placement flush against the boundary start", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 0, y: 0 },
      menu: { width: 50, height: 50 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.left).toBe(8);
    expect(result.top).toBe(8);
    expect(result.maxWidth).toBeNull();
    expect(result.maxHeight).toBeNull();
  });

  it("caps only the axis that is oversized, leaving the axis that fits uncapped", () => {
    const result = resolveMenuPlacement({
      anchor: { x: 50, y: 400 },
      menu: { width: 200, height: 150 },
      boundary: { left: 0, top: 0, width: 100, height: 800 },
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(result.maxWidth).toBe(84);
    expect(result.left).toBe(8);
    expect(result.maxHeight).toBeNull();
  });

  it("defaults the margin to MENU_BOUNDARY_MARGIN when not supplied", () => {
    const withDefault = resolveMenuPlacement({
      anchor: { x: 0, y: 0 },
      menu: { width: 50, height: 50 },
      boundary: VIEWPORT,
    });
    const withExplicitMargin = resolveMenuPlacement({
      anchor: { x: 0, y: 0 },
      menu: { width: 50, height: 50 },
      boundary: VIEWPORT,
      margin: MENU_BOUNDARY_MARGIN,
    });

    expect(withDefault).toEqual(withExplicitMargin);
  });

  describe("with an anchor rect", () => {
    const NODE: IRect = { left: 490, top: 400, width: 20, height: 20 };
    const MENU = { width: 200, height: 100 };

    it("centres the menu over the rect and places it above with the gap", () => {
      const result = resolveMenuPlacement({
        anchor: { x: 500, y: 400 },
        anchorRect: NODE,
        menu: MENU,
        boundary: VIEWPORT,
      });

      expect(result).toEqual({
        left: 400,
        top: 400 - ANCHOR_RECT_GAP - 100,
        maxWidth: null,
        maxHeight: null,
      });
    });

    it("flips below the rect when there is no room above", () => {
      const nearTop = { ...NODE, top: 50 };
      const result = resolveMenuPlacement({
        anchor: { x: 500, y: 50 },
        anchorRect: nearTop,
        menu: MENU,
        boundary: VIEWPORT,
      });

      expect(result.top).toBe(50 + 20 + ANCHOR_RECT_GAP);
      expect(result.left).toBe(400);
    });

    it("keeps the menu inside the boundary when centring would overflow the side", () => {
      const nearRight = { ...NODE, left: 950 };
      const result = resolveMenuPlacement({
        anchor: { x: 960, y: 400 },
        anchorRect: nearRight,
        menu: MENU,
        boundary: VIEWPORT,
      });

      expect(result.left).toBe(1000 - MENU_BOUNDARY_MARGIN - 200);
      expect(result.maxWidth).toBeNull();
    });

    it("shifts into the boundary when neither above nor below fits", () => {
      const result = resolveMenuPlacement({
        anchor: { x: 500, y: 60 },
        anchorRect: { ...NODE, top: 60 },
        menu: MENU,
        boundary: { left: 0, top: 0, width: 1000, height: 150 },
      });

      expect(result.top).toBe(MENU_BOUNDARY_MARGIN);
      expect(result.maxHeight).toBeNull();
    });
  });
});
