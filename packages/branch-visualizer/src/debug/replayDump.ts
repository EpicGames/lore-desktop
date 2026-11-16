// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { combineBranchListsById } from "../utils/combineBranchListsById";

import type { IDebugDump } from "./createDebugDump";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { Store } from "@reduxjs/toolkit";

export interface IReplayResult {
  success: boolean;
  error?: string;
  dump?: IDebugDump;
}

export const parseDumpJson = (jsonString: string): IReplayResult => {
  try {
    const dump = JSON.parse(jsonString) as IDebugDump;

    if (!dump.meta?.version) {
      return { success: false, error: "Missing meta.version" };
    }
    if (!dump.redux) {
      return { success: false, error: "Missing redux state" };
    }
    if (!dump.viewport) {
      return { success: false, error: "Missing viewport state" };
    }
    if (!dump.computed?.graphLayout) {
      return { success: false, error: "Missing computed.graphLayout" };
    }

    return { success: true, dump };
  } catch (error) {
    return {
      success: false,
      error: `Failed to parse JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

export const loadDumpFromFile = async (file: File): Promise<IReplayResult> => {
  try {
    const text = await file.text();
    return parseDumpJson(text);
  } catch (error) {
    return {
      success: false,
      error: `Failed to read file: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

export const loadDumpFromClipboard = async (): Promise<IReplayResult> => {
  try {
    const text = await navigator.clipboard.readText();
    return parseDumpJson(text);
  } catch (error) {
    return {
      success: false,
      error: `Failed to read clipboard: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

export const applyDumpToStore = (
  store: Store,
  dump: IDebugDump
): { success: boolean; error?: string } => {
  try {
    store.dispatch({
      type: "@@DEBUG/REPLACE_STATE",
      payload: dump.redux,
    });

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: `Failed to apply state: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

export const extractMockDataFromDump = (
  dump: IDebugDump
): {
  revisions: unknown[];
  branches: unknown[];
  users: Record<string, unknown>;
  currentUser: unknown;
  reuseLanes: boolean;
} => {
  // Slice names, not bare domain names: a dump holds the whole Redux state,
  // so reading `redux.branches` silently yields nothing.
  const redux = dump.redux as {
    revisionsSlice?: {
      list?: {
        local?: Record<string, Record<string, unknown>>;
        remote?: Record<string, Record<string, unknown>>;
      };
    };
    branchesSlice?: {
      list?: {
        local?: LoreBranchListEntryEventData[];
        remote?: LoreBranchListEntryEventData[];
      };
    };
    usersSlice?: {
      list?: Record<string, unknown>;
      currentUserId?: string | null;
    };
  };

  const flatten = (
    byBranch: Record<string, Record<string, unknown>> | undefined
  ) =>
    Object.values(byBranch ?? {}).flatMap((byRevision) =>
      Object.values(byRevision)
    );

  const revisions = [
    ...flatten(redux.revisionsSlice?.list?.local),
    ...flatten(redux.revisionsSlice?.list?.remote),
  ];

  // De-duplicated as the branch selector does, since a branch existing both
  // locally and remotely appears in both lists.
  const branches = combineBranchListsById(
    redux.branchesSlice?.list?.local ?? [],
    redux.branchesSlice?.list?.remote ?? []
  );

  const users = redux.usersSlice?.list ?? {};
  const currentUserId = redux.usersSlice?.currentUserId ?? null;
  const resolvedUser = currentUserId ? users[currentUserId] : undefined;
  const currentUser =
    currentUserId && resolvedUser
      ? { ...(resolvedUser as object), id: currentUserId }
      : null;

  return {
    revisions,
    branches,
    users,
    currentUser,
    // Dumps that predate the flag were captured with one lane per branch.
    reuseLanes: dump.props?.reuseLanes === true,
  };
};

export const generateTestFromDump = (
  dump: IDebugDump,
  testName: string
): string => {
  const mockData = extractMockDataFromDump(dump);

  return `/**
 * Auto-generated test from debug dump
 * Captured: ${dump.meta.timestamp}
 * Issue: ${testName}
 */

import { describe, it, expect } from "vitest";
import { buildGraphLayout } from "../../utils/graph/graphLayout";

const mockRevisions = ${JSON.stringify(mockData.revisions, null, 2)};

const mockBranches = ${JSON.stringify(mockData.branches, null, 2)};

const mockCurrentUser = ${JSON.stringify(mockData.currentUser, null, 2)};

describe("${testName}", () => {
  it("should reproduce the captured state", () => {
    const layout = buildGraphLayout(
      mockRevisions as any,
      mockBranches as any,
      mockCurrentUser as any,
      undefined,
      undefined,
      undefined,
      undefined,
      null,
      null,
      { reuseLanes: ${mockData.reuseLanes} }
    );

    // Captured diagnostics:
    // ${dump.diagnostics.warnings.join("\\n    // ")}

    // Add your assertions here based on the issue
    expect(Object.keys(layout.nodes).length).toBeGreaterThan(0);
  });
});
`;
};

export const getDumpSummary = (dump: IDebugDump): string => {
  const mockData = extractMockDataFromDump(dump);

  return `
Debug Dump Summary
==================
Captured: ${dump.meta.timestamp}
Version: ${dump.meta.version}
URL: ${dump.meta.url}

Data:
- Revisions: ${mockData.revisions.length}
- Branches: ${mockData.branches.length}
- Users: ${Object.keys(mockData.users).length}

Viewport:
- Position: (${dump.viewport.x.toFixed(2)}, ${dump.viewport.y.toFixed(2)})
- Scale: ${dump.viewport.scale.toFixed(2)}
- Size: ${dump.viewport.width}x${dump.viewport.height}

Computed:
- Graph nodes: ${Object.keys(dump.computed.graphLayout.nodes).length}
- Graph edges: ${dump.computed.graphLayout.edges.length}
- Visible nodes: ${dump.computed.visibleNodeIds.length}
- Rendered labels: ${dump.computed.renderedBranchLabels.length}

Diagnostics:
- Orphaned edges: ${dump.diagnostics.orphanedEdges.length}
- Branches without labels: ${dump.diagnostics.branchesWithoutLabels.length}
- Nodes outside viewport: ${dump.diagnostics.nodesOutsideViewport.length}
- Warnings: ${dump.diagnostics.warnings.length}
${dump.diagnostics.warnings.map((w) => `  - ${w}`).join("\n")}

Console:
- Errors: ${dump.console.errors.length}
- Warnings: ${dump.console.warnings.length}

Realtime:
- Recent events: ${dump.realtime.recentEvents.length}
- Recent actions: ${dump.realtime.recentActions.length}
- Pending requests: ${dump.realtime.pendingRequests.length}
`.trim();
};
