// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const RMB_TAP_THRESHOLD_PX = 5;

export interface IRmbGestureStart {
  clientX: number;
  clientY: number;
  target: EventTarget | null;
}

export interface IRmbTap {
  target: Element;
  clientX: number;
  clientY: number;
}

const isRelease = (endEvent: Event | undefined): endEvent is MouseEvent =>
  endEvent instanceof MouseEvent && endEvent.type === "mouseup";

// d3-zoom shares one gesture across wheel and mouse: a wheel idling mid-press fires its own "end".
export const shouldIgnoreGestureEnd = (
  start: IRmbGestureStart | null,
  endEvent: Event | undefined
): boolean => start !== null && !isRelease(endEvent);

export const resolveRmbTap = (
  start: IRmbGestureStart | null,
  endEvent: Event | undefined
): IRmbTap | null => {
  if (!start) return null;
  if (!isRelease(endEvent)) return null;
  if (!(start.target instanceof Element)) return null;

  const dx = endEvent.clientX - start.clientX;
  const dy = endEvent.clientY - start.clientY;
  if (Math.hypot(dx, dy) > RMB_TAP_THRESHOLD_PX) return null;

  return {
    target: start.target,
    clientX: endEvent.clientX,
    clientY: endEvent.clientY,
  };
};
