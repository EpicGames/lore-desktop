// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface IZoomTooltipKeys {
  zoomIn: string;
  zoomOut: string;
}

export const getZoomTooltipKeys = (
  canZoomIn: boolean,
  canZoomOut: boolean
): IZoomTooltipKeys => {
  if (!canZoomIn && !canZoomOut) {
    return {
      zoomIn: "zoomControls.graphFitsInView",
      zoomOut: "zoomControls.graphFitsInView",
    };
  }

  return {
    zoomIn: canZoomIn ? "zoomControls.zoomIn" : "zoomControls.zoomInDisabled",
    zoomOut: canZoomOut
      ? "zoomControls.zoomOut"
      : "zoomControls.zoomOutDisabled",
  };
};
