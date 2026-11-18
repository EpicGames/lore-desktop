// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { DEBUG_DUMP_ENABLED } from "./captureConsole";

interface IDiagnosticsParams {
  graphLayout: {
    nodes: Record<string, unknown>;
    edges: unknown[];
    branchLanes: Record<string, number | undefined>;
    archiveIcons?: unknown[];
    branches?: unknown[];
  };
  visibleNodeIds: string[];
  renderedBranchLabels: string[];
  reduxState: Record<string, unknown>;
}

interface IDiagnosticsResult {
  orphanedEdges: string[];
  branchesWithoutLabels: string[];
  nodesOutsideViewport: string[];
  warnings: string[];
}

const findOrphanedEdges = (graphLayout: {
  nodes: Record<string, unknown>;
  edges: unknown[];
}): string[] => {
  const orphaned: string[] = [];
  const nodeIds = new Set(Object.keys(graphLayout.nodes));

  for (const edge of graphLayout.edges) {
    const e = edge as { from?: string; to?: string };
    if (e.from && !nodeIds.has(e.from)) {
      orphaned.push(`Edge from=${e.from} (node missing)`);
    }
    if (e.to && !nodeIds.has(e.to)) {
      orphaned.push(`Edge to=${e.to} (node missing)`);
    }
  }

  return orphaned;
};

const findBranchesWithoutLabels = (
  graphLayout: {
    nodes: Record<string, unknown>;
    branchLanes: Record<string, number | undefined>;
  },
  renderedBranchLabels: string[],
  reduxState: Record<string, unknown>
): string[] => {
  const missingLabels: string[] = [];
  const renderedSet = new Set(renderedBranchLabels);

  const branchesWithNodes = new Set<string>();
  for (const node of Object.values(graphLayout.nodes)) {
    const n = node as { branchId?: string };
    if (n.branchId) {
      branchesWithNodes.add(n.branchId);
    }
  }

  for (const branchId of branchesWithNodes) {
    const branchesSlice = reduxState.branchesSlice as {
      list?: {
        local?: { id: string; displayName?: string; name?: string }[];
        remote?: { id: string; displayName?: string; name?: string }[];
      };
      archivedBranches?: Record<
        string,
        { id: string; displayName?: string; name?: string }
      >;
    };

    const allBranches = [
      ...(branchesSlice?.list?.local || []),
      ...(branchesSlice?.list?.remote || []),
      ...Object.values(branchesSlice?.archivedBranches || {}),
    ];

    const branch = allBranches.find((b) => b.id === branchId);
    const branchName = branch?.displayName || branch?.name || branchId;

    if (!renderedSet.has(branchName)) {
      missingLabels.push(branchName);
    }
  }

  return missingLabels;
};

const checkDataConsistency = (
  graphLayout: {
    nodes: Record<string, unknown>;
    edges: unknown[];
    branchLanes: Record<string, number | undefined>;
  },
  reduxState: Record<string, unknown>
): string[] => {
  const warnings: string[] = [];

  const branchesSlice = reduxState.branchesSlice as {
    list?: {
      local?: { id: string }[];
      remote?: { id: string }[];
    };
  };

  const allBranchIds = new Set([
    ...(branchesSlice?.list?.local?.map((b) => b.id) || []),
    ...(branchesSlice?.list?.remote?.map((b) => b.id) || []),
  ]);

  const branchesInGraph = new Set(Object.keys(graphLayout.branchLanes));

  for (const branchId of allBranchIds) {
    if (!branchesInGraph.has(branchId)) {
      warnings.push(`Branch ${branchId} in Redux but not in graph layout`);
    }
  }

  const revisionsSlice = reduxState.revisionsSlice as {
    list?: {
      local?: Record<string, Record<string, { revision: string }>>;
      remote?: Record<string, Record<string, { revision: string }>>;
    };
  };

  const localRevisions = Object.values(
    revisionsSlice?.list?.local || {}
  ).flatMap((branchRevisions) => Object.values(branchRevisions));
  const remoteRevisions = Object.values(
    revisionsSlice?.list?.remote || {}
  ).flatMap((branchRevisions) => Object.values(branchRevisions));
  const allRevisionIds = new Set([
    ...localRevisions.map((r) => r.revision),
    ...remoteRevisions.map((r) => r.revision),
  ]);

  const nodesInGraph = new Set(Object.keys(graphLayout.nodes));

  let missingNodeCount = 0;
  for (const revisionId of allRevisionIds) {
    if (!nodesInGraph.has(revisionId)) {
      missingNodeCount += 1;
    }
  }

  if (missingNodeCount > 0) {
    warnings.push(
      `${missingNodeCount} revisions in Redux but no corresponding graph nodes`
    );
  }

  return warnings;
};

export const runDiagnostics = (
  params: IDiagnosticsParams
): IDiagnosticsResult => {
  if (!DEBUG_DUMP_ENABLED) {
    return {
      orphanedEdges: [],
      branchesWithoutLabels: [],
      nodesOutsideViewport: [],
      warnings: [],
    };
  }

  const { graphLayout, visibleNodeIds, renderedBranchLabels, reduxState } =
    params;
  const warnings: string[] = [];

  const orphanedEdges = findOrphanedEdges(graphLayout);
  if (orphanedEdges.length > 0) {
    warnings.push(
      `Found ${orphanedEdges.length} edges pointing to non-existent nodes`
    );
  }

  const branchesWithoutLabels = findBranchesWithoutLabels(
    graphLayout,
    renderedBranchLabels,
    reduxState
  );
  if (branchesWithoutLabels.length > 0) {
    warnings.push(
      `Found ${branchesWithoutLabels.length} branches without rendered labels`
    );
  }

  const allNodeIds = Object.keys(graphLayout.nodes);
  const nodesOutsideViewport = allNodeIds.filter(
    (id) => !visibleNodeIds.includes(id)
  );

  const consistencyWarnings = checkDataConsistency(graphLayout, reduxState);
  warnings.push(...consistencyWarnings);

  return {
    orphanedEdges,
    branchesWithoutLabels,
    nodesOutsideViewport,
    warnings,
  };
};
