// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { clampMenuPosition } from "../clampMenuPosition";

const viewport = { left: 0, top: 0, width: 1000, height: 800 };
const menu = { width: 240, height: 120 };

describe("clampMenuPosition", () => {
  it("returns the point unchanged when the menu fits", () => {
    expect(clampMenuPosition({ x: 100, y: 100 }, menu, viewport)).toEqual({
      x: 100,
      y: 100,
    });
  });

  it("shifts left when the menu would overflow the right edge", () => {
    expect(clampMenuPosition({ x: 900, y: 100 }, menu, viewport)).toEqual({
      x: 760,
      y: 100,
    });
  });

  it("shifts up when the menu would overflow the bottom edge", () => {
    expect(clampMenuPosition({ x: 100, y: 750 }, menu, viewport)).toEqual({
      x: 100,
      y: 680,
    });
  });

  it("never returns a coordinate before the bounds origin", () => {
    const tiny = { left: 0, top: 0, width: 50, height: 50 };
    expect(
      clampMenuPosition({ x: 10, y: 10 }, { width: 100, height: 100 }, tiny)
    ).toEqual({ x: 0, y: 0 });
  });

  describe("with an offset bounds rect", () => {
    // The graph pane sits below the host toolbar and right of the sidebar, so
    // its origin is non-zero — the case the viewport-only signature couldn't
    // express.
    const pane = { left: 450, top: 300, width: 1000, height: 800 };

    it("returns the point unchanged when the menu fits", () => {
      expect(clampMenuPosition({ x: 500, y: 400 }, menu, pane)).toEqual({
        x: 500,
        y: 400,
      });
    });

    it("shifts left to the bounds' right edge, not the viewport's", () => {
      expect(clampMenuPosition({ x: 1400, y: 400 }, menu, pane)).toEqual({
        x: 1210,
        y: 400,
      });
    });

    it("shifts up to the bounds' bottom edge, not the viewport's", () => {
      expect(clampMenuPosition({ x: 500, y: 1050 }, menu, pane)).toEqual({
        x: 500,
        y: 980,
      });
    });

    it("floors at the bounds origin when the point is above or left of it", () => {
      expect(clampMenuPosition({ x: 10, y: 20 }, menu, pane)).toEqual({
        x: 450,
        y: 300,
      });
    });

    it("floors at the bounds origin when the menu is larger than the bounds", () => {
      expect(
        clampMenuPosition(
          { x: 600, y: 500 },
          { width: 2000, height: 2000 },
          pane
        )
      ).toEqual({ x: 450, y: 300 });
    });
  });
});
