// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect, useMemo, useRef } from "react";

import { buildGraphLayout } from "../graph/graphLayout";
import { recordGraphLayoutBuilt } from "../revisionFetchTelemetry";

import type { IBranchListEntry } from "../../state/selectors/selectBranches";
import type { ICurrentUser } from "../../state/selectors/selectUsers";
import type { IRevisionData } from "../../state/slices/revisionsSlice";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const useStableGraphLayout = (
  revisions: IRevisionData[],
  branches: IBranchListEntry[],
  currentUser: ICurrentUser | null,
  edgeOnlyRevisions?: Record<string, IRevisionData>,
  archivedBranches?: Record<string, LoreBranchListEntryEventData>,
  revealedArchivedBranchIds?: string[],
  syncedBranchId?: string | null,
  currentRevisionId?: string | null,
  reuseLanes = false,
  layoutAnchorNodeId: string | null = null
) => {
  const previousPositionsRef = useRef<Record<string, number>>({});

  const graphStructure = useMemo(() => {
    const start = performance.now();
    const layout = buildGraphLayout(
      revisions,
      branches,
      currentUser,
      edgeOnlyRevisions,
      previousPositionsRef.current,
      archivedBranches,
      revealedArchivedBranchIds,
      syncedBranchId ?? null,
      currentRevisionId ?? null,
      { reuseLanes, anchorNodeId: layoutAnchorNodeId ?? undefined }
    );
    recordGraphLayoutBuilt(performance.now() - start);
    return layout;
  }, [
    revisions,
    branches,
    currentUser,
    edgeOnlyRevisions,
    archivedBranches,
    revealedArchivedBranchIds,
    syncedBranchId,
    currentRevisionId,
    reuseLanes,
    layoutAnchorNodeId,
  ]);

  useEffect(() => {
    const next: Record<string, number> = {};
    for (const node of Object.values(graphStructure.nodes)) {
      next[node.id] = node.x;
    }
    previousPositionsRef.current = next;
  }, [graphStructure.nodes]);

  return graphStructure;
};
