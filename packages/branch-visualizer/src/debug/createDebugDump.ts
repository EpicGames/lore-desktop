// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { DEBUG_DUMP_ENABLED, getCapturedLogs } from "./captureConsole";
import { runDiagnostics } from "./diagnostics";
import { getEventHistory } from "./eventHistory";

import type { IViewportState } from "../utils/hooks/useViewport";
import type { Store } from "@reduxjs/toolkit";

const VERSION = "1.0.0";

export interface IDebugDumpMeta {
  timestamp: string;
  version: string;
  url: string;
  userAgent: string;
}

export interface IDebugDumpViewport {
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
}

export interface IDebugDumpComputed {
  graphLayout: {
    nodes: Record<string, unknown>;
    edges: unknown[];
    branchLanes: Record<string, number | undefined>;
    archiveIcons?: unknown[];
    branches?: unknown[];
  };
  visibleNodeIds: string[];
  visibleEdgeKeys: string[];
  renderedBranchLabels: string[];
}

export interface IDebugDump {
  meta: IDebugDumpMeta;
  redux: Record<string, unknown>;
  props: Record<string, unknown>;
  viewport: IDebugDumpViewport;
  computed: IDebugDumpComputed;
  realtime: {
    recentEvents: unknown[];
    recentActions: unknown[];
    pendingRequests: unknown[];
  };
  console: {
    errors: unknown[];
    warnings: unknown[];
  };
  diagnostics: {
    orphanedEdges: string[];
    branchesWithoutLabels: string[];
    nodesOutsideViewport: string[];
    warnings: string[];
  };
}

export interface IDebugDumpParams {
  store: Store;
  viewport: IViewportState;
  viewportDimensions: { width: number; height: number };
  graphLayout: {
    nodes: Record<string, unknown>;
    edges: unknown[];
    branchLanes: Record<string, number | undefined>;
  };
  visibleNodeIds: string[];
  visibleEdgeKeys: string[];
  renderedBranchLabels: string[];
  props?: Record<string, unknown>;
}

export const createDebugDump = (
  params: IDebugDumpParams
): IDebugDump | null => {
  if (!DEBUG_DUMP_ENABLED) {
    return null;
  }

  const {
    store,
    viewport,
    viewportDimensions,
    graphLayout,
    visibleNodeIds,
    visibleEdgeKeys,
    renderedBranchLabels,
    props = {},
  } = params;

  const reduxState = store.getState() as Record<string, unknown>;
  const consoleLogs = getCapturedLogs();
  const eventHistory = getEventHistory() as {
    recentEvents: unknown[];
    recentActions: unknown[];
    pendingRequests: unknown[];
  };
  const diagnostics = runDiagnostics({
    graphLayout,
    visibleNodeIds,
    renderedBranchLabels,
    reduxState,
  });

  return {
    meta: {
      timestamp: new Date().toISOString(),
      version: VERSION,
      url: typeof window !== "undefined" ? window.location.href : "",
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    },
    redux: reduxState,
    props,
    viewport: {
      x: viewport.x,
      y: viewport.y,
      scale: viewport.scale,
      width: viewportDimensions.width,
      height: viewportDimensions.height,
    },
    computed: {
      graphLayout,
      visibleNodeIds,
      visibleEdgeKeys,
      renderedBranchLabels,
    },
    realtime: eventHistory,
    console: consoleLogs,
    diagnostics,
  };
};

export const serializeDebugDump = (dump: IDebugDump): string => {
  return JSON.stringify(dump, null, 2);
};

export const copyDebugDumpToClipboard = async (
  dump: IDebugDump
): Promise<boolean> => {
  try {
    const json = serializeDebugDump(dump);
    await navigator.clipboard.writeText(json);
    return true;
  } catch (error) {
    console.error("Failed to copy debug dump to clipboard:", error);
    return false;
  }
};

export const downloadDebugDump = (dump: IDebugDump): void => {
  const json = serializeDebugDump(dump);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `branch-visualizer-debug-${dump.meta.timestamp.replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
