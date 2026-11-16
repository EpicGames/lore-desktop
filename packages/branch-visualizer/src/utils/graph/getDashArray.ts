// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BASE_SCALE } from "./constants";

export const DASH_SIZE = 4;
export const DASH_GAP = 4;
const REFERENCE_THICKNESS = 2;

export const getDashArray = (thickness: number): string => {
  const gap = DASH_GAP * Math.max(1, thickness / REFERENCE_THICKNESS);
  return `${DASH_SIZE / BASE_SCALE} ${gap / BASE_SCALE}`;
};
