// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const DEFAULT_PAN_THRESHOLD_FRACTION = 0.2;

export interface IPanTriggerArgs {
  viewportMinX: number;
  leftmostLoadedX: number;
  rightmostLoadedX: number;
  threshold?: number;
}

export const shouldTriggerProgressiveLoad = ({
  viewportMinX,
  leftmostLoadedX,
  rightmostLoadedX,
  threshold = DEFAULT_PAN_THRESHOLD_FRACTION,
}: IPanTriggerArgs): boolean => {
  const loadedSpan = rightmostLoadedX - leftmostLoadedX;
  if (loadedSpan <= 0) return false;
  const distanceFromLeftmost = viewportMinX - leftmostLoadedX;
  return distanceFromLeftmost < threshold * loadedSpan;
};
