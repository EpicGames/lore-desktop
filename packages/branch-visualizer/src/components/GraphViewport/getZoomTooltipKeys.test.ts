// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getZoomTooltipKeys } from "./getZoomTooltipKeys";
import en from "../../translations/en/common.json";

describe("getZoomTooltipKeys", () => {
  it("uses the per-direction labels when both directions are available", () => {
    expect(getZoomTooltipKeys(true, true)).toEqual({
      zoomIn: "zoomControls.zoomIn",
      zoomOut: "zoomControls.zoomOut",
    });
  });

  it("marks only zoom in as disabled when at maximum zoom", () => {
    expect(getZoomTooltipKeys(false, true)).toEqual({
      zoomIn: "zoomControls.zoomInDisabled",
      zoomOut: "zoomControls.zoomOut",
    });
  });

  it("marks only zoom out as disabled when at minimum zoom", () => {
    expect(getZoomTooltipKeys(true, false)).toEqual({
      zoomIn: "zoomControls.zoomIn",
      zoomOut: "zoomControls.zoomOutDisabled",
    });
  });

  it("uses the fits-in-view label on both buttons when neither direction is available", () => {
    expect(getZoomTooltipKeys(false, false)).toEqual({
      zoomIn: "zoomControls.graphFitsInView",
      zoomOut: "zoomControls.graphFitsInView",
    });
  });

  it("only returns keys that exist in the translations", () => {
    const translations: Record<string, string> = en;
    const combinations: [boolean, boolean][] = [
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ];

    for (const [canZoomIn, canZoomOut] of combinations) {
      const { zoomIn, zoomOut } = getZoomTooltipKeys(canZoomIn, canZoomOut);
      expect(translations[zoomIn]).toBeTypeOf("string");
      expect(translations[zoomOut]).toBeTypeOf("string");
    }
  });
});
