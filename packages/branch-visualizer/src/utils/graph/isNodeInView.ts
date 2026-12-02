// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { DATE_AXIS_HEIGHT_PX, NODE_RADIUS } from "./constants";

import type { IViewportDimensions, TGraphNode } from "../../types/types";
import type { IViewportState } from "../hooks/useViewport";

export const isNodeInView = (
  node: TGraphNode,
  viewport: IViewportState,
  dimensions: IViewportDimensions
): boolean => {
  const screenX = node.x * viewport.scale + viewport.x;
  const screenY = node.y * viewport.scale + viewport.y;
  return (
    screenX >= NODE_RADIUS &&
    screenX <= dimensions.width - NODE_RADIUS &&
    screenY >= DATE_AXIS_HEIGHT_PX + NODE_RADIUS &&
    screenY <= dimensions.height - NODE_RADIUS
  );
};
