// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shouldTriggerProgressiveLoad } from "./shouldTriggerProgressiveLoad";

describe("shouldTriggerProgressiveLoad", () => {
  it("returns false when viewport's left edge is far from leftmost loaded revision", () => {
    // Viewport covers [-50, 150]; leftmost loaded at -200, span 200
    // Distance from viewport-left to leftmost: -50 - (-200) = 150
    // Threshold: 0.2 * 200 = 40 → 150 > 40, don't trigger
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -50,
        leftmostLoadedX: -200,
        rightmostLoadedX: 0,
      })
    ).toBe(false);
  });

  it("returns true when viewport's left edge is within threshold of leftmost loaded revision", () => {
    // Viewport-left at -180, leftmost at -200, span 200, threshold 40
    // Distance: -180 - (-200) = 20 < 40 → trigger
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -180,
        leftmostLoadedX: -200,
        rightmostLoadedX: 0,
      })
    ).toBe(true);
  });

  it("returns true when viewport has already panned past leftmost loaded revision", () => {
    // Viewport-left at -250, leftmost at -200 — leftmost is INSIDE viewport
    // Distance: -250 - (-200) = -50 < 40 → trigger
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -250,
        leftmostLoadedX: -200,
        rightmostLoadedX: 0,
      })
    ).toBe(true);
  });

  it("returns false when loaded span is zero (single revision)", () => {
    // Single revision collapses span to 0; avoid divide-by-zero and spurious triggers
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -50,
        leftmostLoadedX: 0,
        rightmostLoadedX: 0,
      })
    ).toBe(false);
  });

  it("accepts a custom threshold fraction", () => {
    // Viewport-left at -150, leftmost at -200, span 200, custom threshold 0.5 → 100
    // Distance: 50 < 100 → trigger at 0.5 but not at 0.2 (distance 50 > 40)
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -150,
        leftmostLoadedX: -200,
        rightmostLoadedX: 0,
        threshold: 0.2,
      })
    ).toBe(false);
    expect(
      shouldTriggerProgressiveLoad({
        viewportMinX: -150,
        leftmostLoadedX: -200,
        rightmostLoadedX: 0,
        threshold: 0.5,
      })
    ).toBe(true);
  });
});
