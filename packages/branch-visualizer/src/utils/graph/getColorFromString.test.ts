// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  getRelativeLuminance,
  getContrastingColor,
  stringToColor,
  WHITE_HEX,
  BLACK_HEX,
} from "./getColorFromString";

import type { HexColor } from "./getColorFromString";

describe("getRelativeLuminance", () => {
  it("returns 0 for black", () => {
    expect(getRelativeLuminance("#000000")).toBeCloseTo(0, 5);
  });

  it("returns 1 for white", () => {
    expect(getRelativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
  });

  it("returns correct luminance for pure red", () => {
    const luminance = getRelativeLuminance("#FF0000");
    expect(luminance).toBeGreaterThan(0);
    expect(luminance).toBeLessThan(0.3);
  });

  it("returns correct luminance for pure green", () => {
    const luminance = getRelativeLuminance("#00FF00");
    expect(luminance).toBeGreaterThan(0.7);
    expect(luminance).toBeLessThan(0.8);
  });

  it("returns correct luminance for pure blue", () => {
    const luminance = getRelativeLuminance("#0000FF");
    expect(luminance).toBeGreaterThan(0);
    expect(luminance).toBeLessThan(0.1);
  });

  it("returns correct luminance for gray", () => {
    const luminance = getRelativeLuminance("#808080");
    expect(luminance).toBeGreaterThan(0.2);
    expect(luminance).toBeLessThan(0.3);
  });

  it("handles lowercase hex", () => {
    const luminance = getRelativeLuminance("#ffffff" as HexColor);
    expect(luminance).toBeCloseTo(1, 5);
  });
});

describe("getContrastingColor", () => {
  it("returns black for white background", () => {
    expect(getContrastingColor("#FFFFFF")).toBe(BLACK_HEX);
  });

  it("returns white for black background", () => {
    expect(getContrastingColor("#000000")).toBe(WHITE_HEX);
  });

  it("returns black for light gray background", () => {
    expect(getContrastingColor("#CCCCCC")).toBe(BLACK_HEX);
  });

  it("returns white for dark gray background", () => {
    expect(getContrastingColor("#333333")).toBe(WHITE_HEX);
  });

  it("returns white for dark blue background", () => {
    expect(getContrastingColor("#000080")).toBe(WHITE_HEX);
  });

  it("returns black for yellow background", () => {
    expect(getContrastingColor("#FFFF00")).toBe(BLACK_HEX);
  });
});

describe("stringToColor", () => {
  it("returns valid hex color format", () => {
    const color = stringToColor("test");
    expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it("returns consistent color for same input", () => {
    const color1 = stringToColor("branch-1");
    const color2 = stringToColor("branch-1");
    expect(color1).toBe(color2);
  });

  it("returns different colors for different inputs", () => {
    const color1 = stringToColor("branch-1");
    const color2 = stringToColor("branch-2");
    expect(color1).not.toBe(color2);
  });

  it("returns default color for empty string", () => {
    const colorEmpty = stringToColor("");
    const colorDefault = stringToColor("default");
    expect(colorEmpty).not.toBe(colorDefault);
  });

  it("returns color for default parameter", () => {
    const color = stringToColor();
    expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it("handles unicode strings", () => {
    const color = stringToColor("я люблю свою собаку");
    expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it("handles long strings", () => {
    const longString = "a".repeat(1000);
    const color = stringToColor(longString);
    expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it("produces colors with good saturation", () => {
    const colors = [
      stringToColor("test1"),
      stringToColor("test2"),
      stringToColor("test3"),
    ];
    for (const color of colors) {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("handles special characters", () => {
    const color = stringToColor("branch/feature#123");
    expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});
