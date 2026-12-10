// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect, useMemo, useReducer, useRef } from "react";

import { buildGraphLayout } from "../graph/graphLayout";
import { recordGraphLayoutBuilt } from "../revisionFetchTelemetry";

import type { IBranchListEntry } from "../../state/selectors/selectBranches";
import type { ICurrentUser } from "../../state/selectors/selectUsers";
import type { IRevisionData } from "../../state/slices/revisionsSlice";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// Wait this many times the last build duration between layout rebuilds, so a
// bulk load spends at most ~1/(1+factor) of the main thread on layout.
export const LAYOUT_THROTTLE_FACTOR = 3;
export const LAYOUT_THROTTLE_MAX_MS = 2000;

interface ILayoutData {
  revisions: IRevisionData[];
  branches: IBranchListEntry[];
  edgeOnlyRevisions?: Record<string, IRevisionData>;
  archivedBranches?: Record<string, LoreBranchListEntryEventData>;
}

// Leading edge applies at once after a quiet period; changes arriving faster
// than the adaptive interval collapse into one trailing apply of the latest.
const useCoalescedLayoutData = (
  data: ILayoutData,
  lastBuildMsRef: { current: number },
  sourceKey: unknown
): ILayoutData => {
  const appliedRef = useRef(data);
  const lastAppliedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const lastSourceKeyRef = useRef(sourceKey);
  const [, forceRender] = useReducer((n: number) => n + 1, 0);

  const interval = Math.min(
    LAYOUT_THROTTLE_MAX_MS,
    lastBuildMsRef.current * LAYOUT_THROTTLE_FACTOR
  );
  const elapsed = performance.now() - lastAppliedAtRef.current;
  const prev = appliedRef.current;
  const sourceChanged = !Object.is(lastSourceKeyRef.current, sourceKey);
  // Only growth within the same repository and filter is bulk streaming;
  // repo switches, filter changes, and shrinks apply immediately.
  const isGrowth =
    !sourceChanged &&
    (data.revisions.length > prev.revisions.length ||
      data.branches.length > prev.branches.length);
  if (sourceChanged || (prev !== data && (!isGrowth || elapsed >= interval))) {
    appliedRef.current = data;
    lastAppliedAtRef.current = performance.now();
    lastSourceKeyRef.current = sourceKey;
  }

  const stale = appliedRef.current !== data;
  useEffect(() => {
    if (!stale) return;
    const wait = Math.max(
      0,
      interval - (performance.now() - lastAppliedAtRef.current)
    );
    const timer = setTimeout(() => {
      appliedRef.current = data;
      lastAppliedAtRef.current = performance.now();
      lastSourceKeyRef.current = sourceKey;
      forceRender();
    }, wait);
    return () => clearTimeout(timer);
  }, [stale, data, interval, sourceKey]);

  return appliedRef.current;
};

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
  layoutAnchorNodeId: string | null = null,
  sourceKey?: unknown
) => {
  const previousPositionsRef = useRef<Record<string, number>>({});
  const lastBuildMsRef = useRef(0);

  const liveData = useMemo(
    () => ({ revisions, branches, edgeOnlyRevisions, archivedBranches }),
    [revisions, branches, edgeOnlyRevisions, archivedBranches]
  );
  const data = useCoalescedLayoutData(liveData, lastBuildMsRef, sourceKey);

  const graphStructure = useMemo(() => {
    const start = performance.now();
    const layout = buildGraphLayout(
      data.revisions,
      data.branches,
      currentUser,
      data.edgeOnlyRevisions,
      previousPositionsRef.current,
      data.archivedBranches,
      revealedArchivedBranchIds,
      syncedBranchId ?? null,
      currentRevisionId ?? null,
      { reuseLanes, anchorNodeId: layoutAnchorNodeId ?? undefined }
    );
    lastBuildMsRef.current = performance.now() - start;
    recordGraphLayoutBuilt(lastBuildMsRef.current);
    return layout;
  }, [
    data,
    currentUser,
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
