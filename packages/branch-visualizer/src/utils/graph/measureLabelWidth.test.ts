// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { clearLabelWidthCache, measureLabelWidth } from "./measureLabelWidth";

const stubContext = (widthByText: Record<string, number>) => {
  const measureText = vi.fn((text: string) => ({
    width: widthByText[text] ?? 0,
  }));
  const ctx = { font: "", measureText } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  return measureText;
};

describe("measureLabelWidth", () => {
  beforeEach(() => {
    clearLabelWidthCache();
  });

  it("measures text via the canvas context", () => {
    stubContext({ "Aug 3, 2024": 42 });
    expect(measureLabelWidth("Aug 3, 2024", "12px Roboto")).toBe(42);
  });

  it("hits the cache on repeated calls for the same text and font", () => {
    const measureText = stubContext({ "Aug 3, 2024": 42 });
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    expect(measureText).toHaveBeenCalledTimes(1);
  });

  it("does not create a canvas node on a cache hit", () => {
    stubContext({ "Aug 3, 2024": 42 });
    const createElement = vi.spyOn(document, "createElement");
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    createElement.mockClear();
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    expect(createElement).not.toHaveBeenCalled();
  });

  it("treats the same text under a different font as a separate cache entry", () => {
    const measureText = stubContext({ "Aug 3, 2024": 42 });
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    measureLabelWidth("Aug 3, 2024", "14px Roboto");
    expect(measureText).toHaveBeenCalledTimes(2);
  });

  it("clearLabelWidthCache forces the next call to remeasure", () => {
    const measureText = stubContext({ "Aug 3, 2024": 42 });
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    clearLabelWidthCache();
    measureLabelWidth("Aug 3, 2024", "12px Roboto");
    expect(measureText).toHaveBeenCalledTimes(2);
  });

  it("returns 0 without throwing when no canvas context is available", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(() => measureLabelWidth("Aug 3, 2024", "12px Roboto")).not.toThrow();
    expect(measureLabelWidth("Aug 3, 2024", "12px Roboto")).toBe(0);
  });
});
