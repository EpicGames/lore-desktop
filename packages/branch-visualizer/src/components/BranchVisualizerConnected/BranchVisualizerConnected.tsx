// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shallowEqual } from "react-redux";

import {
  startConsoleCapture,
  stopConsoleCapture,
} from "../../debug/captureConsole";
import { InternalDebugDumpButton } from "../../debug/InternalDebugDumpButton";
import {
  branchListRequested,
  revisionInfoRequested,
} from "../../state/actions/branchList";
import { initStore } from "../../state/actions/initStore";
import { getMissingParentRevisions } from "../../state/actions/revisionHistory";
import { currentUserInfoRequested } from "../../state/actions/userInfo";
import { useAppDispatch, useAppSelector, useAppStore } from "../../state/hooks";
import { selectAllBranchRevisionsLoaded } from "../../state/selectors/selectAllBranchRevisionsLoaded";
import { selectCurrentBranchId } from "../../state/selectors/selectBranches";
import { selectBranchRevisionsLoadProgress } from "../../state/selectors/selectBranchRevisionsLoadProgress";
import { selectCurrentBranchRevisionsLoaded } from "../../state/selectors/selectCurrentBranchRevisionsLoaded";
import { selectHasNoRevisions } from "../../state/selectors/selectHasNoRevisions";
import { selectMissingRevisions } from "../../state/selectors/selectMissingRevisions";
import { selectRevisionsById } from "../../state/selectors/selectRevisions";
import { viewedBranchChanged } from "../../state/slices/branchesSlice";
import {
  clearSelectedRevision,
  focusRequested,
  focusRequestDropped,
} from "../../state/slices/revisionsSlice";
import { isDevMode } from "../../state/store";
import { notifyRevisionSelected } from "../../utils/graph/notifyRevisionSelected";
import {
  recordLoadCompleted,
  recordRevealed,
  setRevisionFetchTelemetryEnabled,
} from "../../utils/revisionFetchTelemetry";
import { BranchLoadProgress } from "../BranchLoadProgress";
import { ContextMenu } from "../ContextMenu";
import { ErrorBoundary } from "../ErrorBoundary";
import { ErrorRenderer } from "../ErrorRenderer";
import { FullscreenErrorLayout } from "../FullscreenErrorLayout";
import { GraphLayoutProviderConnected } from "../GraphLayoutProviderConnected/GraphLayoutProviderConnected";
import { GraphViewport } from "../GraphViewport/GraphViewport";
import { LoadingOverlay } from "../LoadingOverlay";
import { NoRevisionsMessage } from "../NoRevisionsMessage";

import type {
  BranchLabelClickHandler,
  MenuRenderFunction,
  NodeMenuTrigger,
  MenuState,
  SwitchBranchRequestHandler,
  RevisionSelectedHandler,
} from "../../types/contextMenu";
import type { IUseViewportCallbacks } from "../../utils/hooks/useViewport";

export interface IBranchVisualizerProps {
  onMenuTrigger?: MenuRenderFunction;
  onSwitchBranchRequest?: SwitchBranchRequestHandler;
  nodeMenuTrigger?: NodeMenuTrigger;
  onRevisionSelected?: RevisionSelectedHandler;
  onBranchLabelClick?: BranchLabelClickHandler;
  menuBoundingElement?: HTMLElement;
  // Opt-in revision-fetch telemetry collection. The library reads no
  // environment of its own, so the embedding host owns the switch (e.g. wiring
  // it to its own dev-mode flag).
  telemetryEnabled?: boolean;
  // Sizes the initial per-branch revision-history fetch; omitted keeps library defaults.
  revisionBatchSize?: number;
  remoteBranchesEnabled?: boolean | "pending";
  // Lane compaction: branches whose extents do not overlap share a lane, and
  // every child branch sits below its parent. Off keeps one lane per branch.
  reuseLanes?: boolean;
}

const containerStyles = {
  width: "100%",
  height: "100%",
  flex: 1,
  display: "flex",
  flexDirection: "column" as const,
  color: themeVars.color.foreground.primary,
  fontSize: "1rem",
  position: "relative" as const,
};

const devBadgeStyles = {
  position: "absolute" as const,
  bottom: 16,
  left: 16,
  zIndex: 10,
  padding: "4px 8px",
  backgroundColor: "rgba(0, 0, 0, 0.6)",
  color: "#aaa",
  borderRadius: 4,
  fontSize: "0.75rem",
  fontFamily: "monospace",
  pointerEvents: "none" as const,
};

const renderBoundaryError = (error: Error) => (
  <FullscreenErrorLayout>
    <ErrorRenderer error={error} />
  </FullscreenErrorLayout>
);

// Owns the progress subscription so the blocking-overlay phase does not put
// selectBranchRevisionsLoadProgress (a new object per branch arrival) on the
// parent, which would re-render the whole graph tree. Unmounted at reveal.
const InitialLoadOverlay = memo(function InitialLoadOverlay() {
  const { current, total } = useAppSelector(
    selectBranchRevisionsLoadProgress,
    shallowEqual
  );

  return <LoadingOverlay isLoading current={current} total={total} />;
});

// Dev-only, so its selectRevisionsById subscription must not exist in a
// production build's parent render.
const DevStatsBadge = memo(function DevStatsBadge() {
  const revisionsById = useAppSelector(selectRevisionsById);
  const currentCutoffDate = useAppSelector(
    (state) => state.revisionsSlice.currentCutoffDate
  );

  return (
    <div style={devBadgeStyles}>
      {Object.keys(revisionsById).length} revisions
      {currentCutoffDate
        ? ` · cutoff ${new Date(currentCutoffDate).toLocaleString()}`
        : ""}
    </div>
  );
});

export const BranchVisualizerConnected = ({
  onMenuTrigger,
  onSwitchBranchRequest,
  nodeMenuTrigger,
  onRevisionSelected,
  onBranchLabelClick,
  menuBoundingElement,
  telemetryEnabled = false,
  revisionBatchSize,
  remoteBranchesEnabled = true,
  reuseLanes = false,
}: IBranchVisualizerProps = {}) => {
  const dispatch = useAppDispatch();
  const latchedRemoteBranchesEnabled = useRef<boolean | null>(null);
  const warnedIgnoredModeChange = useRef(false);
  if (
    latchedRemoteBranchesEnabled.current === null &&
    remoteBranchesEnabled !== "pending"
  ) {
    latchedRemoteBranchesEnabled.current = remoteBranchesEnabled;
  } else if (
    latchedRemoteBranchesEnabled.current !== null &&
    remoteBranchesEnabled !== "pending" &&
    remoteBranchesEnabled !== latchedRemoteBranchesEnabled.current &&
    !warnedIgnoredModeChange.current
  ) {
    warnedIgnoredModeChange.current = true;
    console.warn(
      `[BranchVisualizer] remoteBranchesEnabled changed to ${remoteBranchesEnabled} after the first value ${latchedRemoteBranchesEnabled.current} was latched; the change is ignored for the life of the component.`
    );
  }
  const listMode = latchedRemoteBranchesEnabled.current;
  const store = useAppStore();
  const missingRevisionIdsMap = useAppSelector(selectMissingRevisions);
  const allRevisionsLoaded = useAppSelector(selectAllBranchRevisionsLoaded);
  const currentBranchLoaded = useAppSelector(
    selectCurrentBranchRevisionsLoaded
  );
  // A repo with no branches never satisfies currentBranchLoaded; without this the overlay never clears.
  const hasNoRevisions = useAppSelector(selectHasNoRevisions);
  const graphVisible = useAppSelector(
    (state) => state.revisionsSlice.graphVisible
  );
  const currentRevisionId = useAppSelector(
    (state) => state.revisionsSlice.currentRevision
  );
  const currentBranchId = useAppSelector(selectCurrentBranchId);

  const [menuState, setMenuState] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleCloseMenu = useCallback(() => {
    setMenuState(null);
  }, []);

  const handleBackgroundClick = useCallback(() => {
    const { selectedRevisionId, selectedBranchId } =
      store.getState().revisionsSlice;
    dispatch(clearSelectedRevision());
    if (!selectedRevisionId && !selectedBranchId) return;
    notifyRevisionSelected(onRevisionSelected, null);
  }, [dispatch, store, onRevisionSelected]);

  const handleFocus = useCallback(() => {
    if (currentRevisionId && currentBranchId) {
      dispatch(viewedBranchChanged(currentBranchId));
      dispatch(
        focusRequested({
          revisionId: currentRevisionId,
          branchId: currentBranchId,
          notify: true,
        })
      );
    }
  }, [dispatch, currentRevisionId, currentBranchId]);

  const viewportCallbacks: IUseViewportCallbacks = useMemo(
    () => ({
      onInteractionStart: (userInitiated) => {
        if (userInitiated) dispatch(focusRequestDropped());
        if (menuState) {
          handleCloseMenu();
        }
      },
      // Prevent D3 from handling events over the menu (allows menu scrolling)
      shouldIgnoreEvent: (event: Event) => {
        if (!menuRef.current) return false;
        return menuRef.current.contains(event.target as Node);
      },
    }),
    [menuState, handleCloseMenu, dispatch]
  );

  // Must stay declared before the init effect below: effects run in declaration
  // order, so collection has to be armed before the first fetch is dispatched or
  // the opening calls go unrecorded.
  useEffect(() => {
    setRevisionFetchTelemetryEnabled(telemetryEnabled);
    return () => setRevisionFetchTelemetryEnabled(false);
  }, [telemetryEnabled]);

  useEffect(() => {
    startConsoleCapture();
    dispatch(initStore());
    dispatch(currentUserInfoRequested());
    dispatch(revisionInfoRequested({ isCurrentRevision: true }));
    return () => stopConsoleCapture();
  }, [dispatch]);

  useEffect(() => {
    if (listMode === null) return;
    dispatch(
      branchListRequested({
        ...(revisionBatchSize === undefined ? {} : { revisionBatchSize }),
        remoteBranchesEnabled: listMode,
      })
    );
  }, [dispatch, listMode, revisionBatchSize]);

  // These effect commits are the transitions we time: reveal (current branch in,
  // graph shown) then load complete (every branch in). The telemetry module is
  // idempotent per load cycle, so no previous-value ref is needed.
  useEffect(() => {
    if (currentBranchLoaded) recordRevealed();
  }, [currentBranchLoaded]);

  useEffect(() => {
    if (allRevisionsLoaded) recordLoadCompleted();
  }, [allRevisionsLoaded]);

  useEffect(() => {
    // Hidden graph: don't chase missing parents nobody is looking at; the
    // dep re-runs this on show. These walks bypass the host's request queue,
    // so an unwatched burst here is unbounded concurrency.
    if (!graphVisible) return;
    if (Object.keys(missingRevisionIdsMap).length) {
      dispatch(getMissingParentRevisions(missingRevisionIdsMap));
    }
  }, [dispatch, missingRevisionIdsMap, graphVisible]);

  return (
    <ErrorBoundary renderError={renderBoundaryError}>
      <div css={containerStyles}>
        <GraphLayoutProviderConnected reuseLanes={reuseLanes}>
          <GraphViewport
            onMenuTrigger={onMenuTrigger}
            onSwitchBranchRequest={onSwitchBranchRequest}
            nodeMenuTrigger={nodeMenuTrigger}
            onRevisionSelected={onRevisionSelected}
            onBranchLabelClick={onBranchLabelClick}
            onMenuStateChange={setMenuState}
            viewportCallbacks={viewportCallbacks}
            onFocus={handleFocus}
            menuOpen={!!menuState}
            onBackgroundClick={handleBackgroundClick}
          />
        </GraphLayoutProviderConnected>
        {!currentBranchLoaded && !hasNoRevisions && <InitialLoadOverlay />}
        <NoRevisionsMessage />
        <BranchLoadProgress />
        {isDevMode && allRevisionsLoaded && <DevStatsBadge />}
        {menuState && (
          <ContextMenu
            key={`${menuState.clientX},${menuState.clientY}`}
            menuState={menuState}
            onClose={handleCloseMenu}
            menuBoundingElement={menuBoundingElement}
            menuRef={menuRef}
          />
        )}
        <InternalDebugDumpButton position="top-right" reuseLanes={reuseLanes} />
      </div>
    </ErrorBoundary>
  );
};
