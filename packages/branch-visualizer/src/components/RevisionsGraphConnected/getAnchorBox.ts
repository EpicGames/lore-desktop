// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface ITooltipRect {
  left: number;
  top: number;
  width: number;
  bottom: number;
}

export interface ITooltipPosition {
  x: number;
  y: number;
}

export interface IAnchorBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type TooltipContent = string | string[];

export type TooltipData =
  | { content: TooltipContent; type: "rect"; rect: ITooltipRect }
  | { content: TooltipContent; type: "position"; position: ITooltipPosition };

export const getAnchorBox = (data: TooltipData): IAnchorBox => {
  if (data.type === "rect") {
    const { rect } = data;
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.bottom - rect.top,
    };
  }
  return { left: data.position.x, top: data.position.y, width: 1, height: 1 };
};
