// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createContext, useContext, useLayoutEffect, useMemo } from "react";

import { useAppSelector } from "../../state/hooks";
import {
  selectBranches,
  selectCurrentBranchId,
} from "../../state/selectors/selectBranches";
import { selectRevealedArchivedBranchIds } from "../../state/selectors/selectRevealedArchivedBranchIds";
import { selectRevisions } from "../../state/selectors/selectRevisions";
import { selectCurrentUser } from "../../state/selectors/selectUsers";
import { findEffectiveSyncedBranchId } from "../../utils/findEffectiveSyncedBranchId";
import { useStableGraphLayout } from "../../utils/hooks/useStableGraphLayout";
import {
  recordGraphRenderCommitted,
  recordGraphRenderStarted,
} from "../../utils/revisionFetchTelemetry";

import type { RootState } from "../../state/store";
import type { buildGraphLayout } from "../../utils/graph/graphLayout";
import type { PropsWithChildren } from "react";

type TGraphStructure = ReturnType<typeof buildGraphLayout>;

const GraphLayoutContext = createContext<TGraphStructure | null>(null);

interface IGraphLayoutProviderProps {
  reuseLanes?: boolean;
}

export const GraphLayoutProviderConnected = ({
  children,
  reuseLanes = false,
}: PropsWithChildren<IGraphLayoutProviderProps>) => {
  recordGraphRenderStarted();
  useLayoutEffect(recordGraphRenderCommitted);

  const branches = useAppSelector(selectBranches);
  const revisions = useAppSelector(selectRevisions);
  const currentUser = useAppSelector(selectCurrentUser);
  const currentBranchId = useAppSelector(selectCurrentBranchId);
  const parentResolutionRevisions = useAppSelector(
    (state: RootState) => state.revisionsSlice.parentResolutionRevisions
  );
  const archivedBranches = useAppSelector(
    (state: RootState) => state.branchesSlice.archivedBranches
  );
  const revealedArchivedBranchIds = useAppSelector(
    selectRevealedArchivedBranchIds
  );
  const layoutAnchorNodeId = useAppSelector(
    (state: RootState) => state.branchesSlice.layoutAnchorNodeId
  );
  const currentRevisionId = useAppSelector(
    (state: RootState) => state.revisionsSlice.currentRevision
  );
  const repositoryId = useAppSelector(
    (state: RootState) => state.revisionsSlice.repositoryId
  );
  const filters = useAppSelector((state: RootState) => state.filtersSlice);
  const layoutSourceKey = useMemo(
    () => ({ repositoryId, filters }),
    [repositoryId, filters]
  );

  const effectiveSyncedBranchId = useMemo(
    () =>
      findEffectiveSyncedBranchId(
        currentBranchId,
        (id) => branches.find((b) => b.id === id) ?? archivedBranches[id]
      ),
    [currentBranchId, branches, archivedBranches]
  );

  const graphStructure = useStableGraphLayout(
    revisions,
    branches,
    currentUser,
    parentResolutionRevisions,
    archivedBranches,
    revealedArchivedBranchIds,
    effectiveSyncedBranchId,
    currentRevisionId,
    reuseLanes,
    layoutAnchorNodeId,
    layoutSourceKey
  );

  return (
    <GraphLayoutContext.Provider value={graphStructure}>
      {children}
    </GraphLayoutContext.Provider>
  );
};

export const useGraphLayoutContext = (): TGraphStructure => {
  const graphStructure = useContext(GraphLayoutContext);
  if (graphStructure === null) {
    throw new Error(
      "useGraphLayoutContext must be used within a GraphLayoutProvider"
    );
  }
  return graphStructure;
};
