// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { BASE_SCALE } from "./constants";
import { DASH_GAP, DASH_SIZE, getDashArray } from "./getDashArray";

const gapOf = (dashArray: string) => Number(dashArray.split(" ")[1]);
const dashOf = (dashArray: string) => Number(dashArray.split(" ")[0]);

describe("getDashArray", () => {
  it("Should keep the base gap for a thin edge", () => {
    expect(getDashArray(1)).toBe(
      `${DASH_SIZE / BASE_SCALE} ${DASH_GAP / BASE_SCALE}`
    );
  });

  it("Should keep the base gap at the reference thickness", () => {
    expect(gapOf(getDashArray(2))).toBe(DASH_GAP / BASE_SCALE);
  });

  it("Should double the gap for the active branch thickness", () => {
    expect(gapOf(getDashArray(4))).toBe((DASH_GAP * 2) / BASE_SCALE);
  });

  it("Should keep the dash length constant across thicknesses", () => {
    for (const thickness of [1, 2, 4, 8]) {
      expect(dashOf(getDashArray(thickness))).toBe(DASH_SIZE / BASE_SCALE);
    }
  });

  it("Should never shrink the gap as thickness grows", () => {
    const gaps = [1, 2, 3, 4, 8].map((t) => gapOf(getDashArray(t)));
    const sorted = [...gaps].sort((a, b) => a - b);
    expect(gaps).toEqual(sorted);
  });

  it("Should clamp to the base gap below the reference thickness", () => {
    expect(gapOf(getDashArray(0))).toBe(DASH_GAP / BASE_SCALE);
  });
});
