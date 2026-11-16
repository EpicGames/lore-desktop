// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { fitMenuToViewport } from "../fitMenuToViewport";

const viewport = { width: 1000, height: 800 };
const menu = { width: 200, height: 150 };
const point = (x: number, y: number) => ({
  top: y,
  bottom: y,
  left: x,
  right: x,
});

describe("fitMenuToViewport", () => {
  it("opens at the cursor when it fits", () => {
    expect(fitMenuToViewport(point(100, 100), menu, viewport)).toEqual({
      x: 100,
      y: 100,
    });
  });

  it("flips above the cursor near the bottom edge", () => {
    expect(fitMenuToViewport(point(100, 750), menu, viewport)).toEqual({
      x: 100,
      y: 600,
    });
  });

  it("flips left of the cursor near the right edge", () => {
    expect(fitMenuToViewport(point(950, 100), menu, viewport)).toEqual({
      x: 750,
      y: 100,
    });
  });

  it("flips both axes in the bottom-right corner", () => {
    expect(fitMenuToViewport(point(990, 790), menu, viewport)).toEqual({
      x: 790,
      y: 640,
    });
  });

  it("opens exactly at the margin boundary without flipping", () => {
    expect(fitMenuToViewport(point(796, 646), menu, viewport)).toEqual({
      x: 796,
      y: 646,
    });
  });

  it("clamps into the viewport when neither side fits", () => {
    expect(
      fitMenuToViewport(
        point(100, 100),
        { width: 200, height: 190 },
        {
          width: 1000,
          height: 200,
        }
      )
    ).toEqual({ x: 100, y: 6 });
  });

  it("pins to the top margin when the menu is taller than the viewport", () => {
    expect(
      fitMenuToViewport(
        point(100, 100),
        { width: 200, height: 500 },
        {
          width: 1000,
          height: 200,
        }
      )
    ).toEqual({ x: 100, y: 4 });
  });

  it("flips an anchored box by aligning the opposite edges", () => {
    const tab = { top: 10, bottom: 40, left: 900, right: 980 };
    expect(fitMenuToViewport(tab, menu, viewport)).toEqual({
      x: 780,
      y: 40,
    });
  });
});
