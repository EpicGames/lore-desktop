// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * Global debug state holder
 *
 * This module provides a way to capture the computed state from inside components
 * without needing to thread props through the entire component tree.
 *
 * Usage:
 * 1. Components call setDebugState() to register their computed state
 * 2. The DebugDumpButton calls getDebugState() when capturing
 */

import { DEBUG_DUMP_ENABLED } from "./captureConsole";

import type { IViewportDimensions } from "../types/types";
import type { IViewportState } from "../utils/hooks/useViewport";

export interface IDebugComputedState {
  graphLayout: {
    nodes: Record<string, unknown>;
    edges: unknown[];
    branchLanes: Record<string, number | undefined>;
  };
  viewport: IViewportState;
  viewportDimensions: { width: number; height: number };
  visibleNodeIds: string[];
  visibleEdgeKeys: string[];
  renderedBranchLabels: string[];
  props: Record<string, unknown>;
}

export type IDebugViewport = IViewportState & IViewportDimensions;

let currentDebugState: IDebugComputedState | null = null;
let currentViewport: IDebugViewport | null = null;

/**
 * Register the current computed state (called from RevisionsGraph)
 */
export const setDebugState = (state: IDebugComputedState): void => {
  if (!DEBUG_DUMP_ENABLED) return;
  currentDebugState = state;
};

/**
 * Get the current computed state (called from DebugDumpButton)
 */
export const getDebugState = (): IDebugComputedState | null => {
  if (!DEBUG_DUMP_ENABLED) return null;
  return currentDebugState;
};

export const setDebugViewport = (
  viewport: IViewportState,
  dimensions: IViewportDimensions
): void => {
  if (!DEBUG_DUMP_ENABLED) return;
  currentViewport = { ...viewport, ...dimensions };
};

export const getDebugViewport = (): IDebugViewport | null => {
  if (!DEBUG_DUMP_ENABLED) return null;
  return currentViewport;
};

/**
 * Clear the debug state
 */
export const clearDebugState = (): void => {
  currentDebugState = null;
  currentViewport = null;
};
