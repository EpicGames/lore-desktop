// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css } from "@emotion/react";
import throttle from "lodash/throttle";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BranchStateControllerContext } from "./BranchStateControllerContext";
import { Grid } from "./Grid";
import { isBackgroundClick } from "./isBackgroundClick";
import { ZoomControls } from "./ZoomControls";
import { setDebugViewport } from "../../debug/debugState";
import { createBranchStateController } from "../../utils/graph/branchStateController";
import {
  BASE_SCALE,
  CANVAS_BACKGROUND_COLOR,
} from "../../utils/graph/constants";
import { useViewport } from "../../utils/hooks/useViewport";
import { DateAxisConnected } from "../DateAxisConnected/DateAxisConnected";
import { BranchTooltip } from "../RevisionsGraphConnected/BranchTooltip";
import { RevisionsGraphConnected } from "../RevisionsGraphConnected/RevisionsGraphConnected";

import type {
  BranchLabelClickHandler,
  MenuRenderFunction,
  NodeMenuTrigger,
  MenuState,
  SwitchBranchRequestHandler,
  RevisionSelectedHandler,
} from "../../types/contextMenu";
import type { IViewportDimensions, TGraphNode } from "../../types/types";
import type {
  IFitToViewportOptions,
  IGraphBounds,
  IUseViewportCallbacks,
} from "../../utils/hooks/useViewport";

const containerCss = css({
  flex: 1,
  overflow: "hidden",
  backgroundColor: CANVAS_BACKGROUND_COLOR,
  touchAction: "none",
  overscrollBehavior: "contain",
  position: "relative",
});

const svgCss = css({
  width: "100%",
  height: "100%",
  userSelect: "none",
});

export interface IGraphViewportProps {
  onMenuTrigger?: MenuRenderFunction;
  onSwitchBranchRequest?: SwitchBranchRequestHandler;
  nodeMenuTrigger?: NodeMenuTrigger;
  onRevisionSelected?: RevisionSelectedHandler;
  onBranchLabelClick?: BranchLabelClickHandler;
  onMenuStateChange: (state: MenuState | null) => void;
  viewportCallbacks?: IUseViewportCallbacks;
  onFocus: () => void;
  menuOpen?: boolean;
  onBackgroundClick?: () => void;
}

// memo'd so an unrelated BranchVisualizerConnected render (menu state, load
// flags) does not re-render the whole viewport subtree.
export const GraphViewport = memo(function GraphViewport({
  onMenuTrigger,
  onSwitchBranchRequest,
  nodeMenuTrigger,
  onRevisionSelected,
  onBranchLabelClick,
  onMenuStateChange,
  viewportCallbacks,
  onFocus,
  menuOpen,
  onBackgroundClick,
}: IGraphViewportProps) {
  const [dimensions, setDimensions] = useState<IViewportDimensions>({
    width: 0,
    height: 0,
  });

  const svgRef = useRef<SVGSVGElement>(null);
  const [branchStateController] = useState(createBranchStateController);
  const callbacksWithPulseStop = useMemo<IUseViewportCallbacks>(
    () => ({
      ...viewportCallbacks,
      onInteractionStart: (userInitiated) => {
        if (userInitiated) {
          branchStateController.clearPulse();
          branchStateController.markUserGesture();
        }
        viewportCallbacks?.onInteractionStart?.(userInitiated);
      },
    }),
    [viewportCallbacks, branchStateController]
  );
  const {
    viewport,
    settledScale,
    containerRef,
    fitToViewport,
    translateViewportY,
    setGraphBounds,
    zoomIn,
    zoomOut,
    canZoomIn,
    canZoomOut,
  } = useViewport(svgRef, callbacksWithPulseStop);
  // The zoom buttons transform programmatically, so D3 reports no user gesture.
  const zoomInByUser = useCallback(() => {
    branchStateController.markUserGesture();
    zoomIn();
  }, [branchStateController, zoomIn]);
  const zoomOutByUser = useCallback(() => {
    branchStateController.markUserGesture();
    zoomOut();
  }, [branchStateController, zoomOut]);

  const setGraphBoundsWrapped = useCallback(
    (bounds: IGraphBounds) => {
      setGraphBounds(bounds);
    },
    [setGraphBounds]
  );
  const fitNodesInViewport = useCallback(
    (node: TGraphNode | null, options?: IFitToViewportOptions) =>
      fitToViewport(node && { x: node.x, y: node.y }, options),
    [fitToViewport]
  );

  const handleSvgClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (
        event.button === 0 &&
        isBackgroundClick(event.target as Element, event.currentTarget)
      ) {
        onBackgroundClick?.();
      }
    },
    [onBackgroundClick]
  );

  useEffect(() => {
    setDebugViewport(viewport, dimensions);
  }, [viewport, dimensions]);

  // Observes the container rather than the window, so a host resizing a
  // neighbouring panel also re-sizes the grid, date axis and node culling.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateDimensions = () => {
      const { width, height } = container.getBoundingClientRect();
      // A display:none (kept-alive, hidden) container measures 0×0; keep the
      // last real size until it is shown again.
      if (width <= 0 || height <= 0) return;
      setDimensions((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height }
      );
    };
    const throttledUpdateDimensions = throttle(updateDimensions, 200);
    updateDimensions(); // initial not throttled
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(throttledUpdateDimensions);
    observer.observe(container);
    return () => {
      observer.disconnect();
      throttledUpdateDimensions.cancel();
    };
  }, [containerRef]);

  return (
    <BranchStateControllerContext.Provider value={branchStateController}>
      <div css={containerCss} ref={containerRef}>
        <svg css={svgCss} ref={svgRef} onClick={handleSvgClick}>
          <Grid
            width={dimensions.width}
            height={dimensions.height}
            scale={viewport.scale / BASE_SCALE}
            offsetX={viewport.x}
            offsetY={viewport.y}
          />
          <g
            transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.scale})`}
          >
            <RevisionsGraphConnected
              menuOpen={menuOpen}
              nodeMenuTrigger={nodeMenuTrigger}
              viewportDimensions={dimensions}
              viewport={viewport}
              fitNodesInViewport={fitNodesInViewport}
              translateViewport={translateViewportY}
              setGraphBounds={setGraphBoundsWrapped}
              onMenuTrigger={onMenuTrigger}
              onSwitchBranchRequest={onSwitchBranchRequest}
              onRevisionSelected={onRevisionSelected}
              onBranchLabelClick={onBranchLabelClick}
              onMenuStateChange={onMenuStateChange}
            />
          </g>
          <DateAxisConnected
            viewport={viewport}
            settledScale={settledScale}
            dimensions={dimensions}
          />
        </svg>
        <BranchTooltip svgRef={svgRef} menuOpen={menuOpen} />
        <ZoomControls
          onZoomIn={zoomInByUser}
          onZoomOut={zoomOutByUser}
          onFocus={onFocus}
          canZoomIn={canZoomIn}
          canZoomOut={canZoomOut}
        />
      </div>
    </BranchStateControllerContext.Provider>
  );
});
