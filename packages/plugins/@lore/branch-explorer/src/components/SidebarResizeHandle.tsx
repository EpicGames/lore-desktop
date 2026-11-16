// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

import { useBranchExplorerTranslation } from "../i18n";

// Bounds match the host file-browser sidebar (SidebarLayout), which a plugin
// cannot import; they are fractions of the window width at drag start.
const MIN_WIDTH_FRACTION = 0.15;
const MAX_WIDTH_FRACTION = 0.4;

// Zero-width anchor so the handle overlays the sidebar's right edge without
// taking layout space from either pane.
const anchorStyle: CSSProperties = {
  position: "relative",
  width: 0,
  flexShrink: 0,
};

// Inline copy of the host's resizeHandleStyle.
const handleStyle: CSSProperties = {
  position: "absolute",
  top: 0,
  bottom: 0,
  right: 0,
  width: 2,
  cursor: "col-resize",
  touchAction: "none",
  background: themeVars.color.border.subtle,
};

const handleActiveStyle: CSSProperties = {
  ...handleStyle,
  background: themeVars.color.transparent.light["035"],
};

interface DragState {
  readonly left: number;
  readonly min: number;
  readonly max: number;
}

export interface SidebarResizeHandleProps {
  readonly sidebarRef: RefObject<HTMLElement | null>;
}

// Writes the width straight to the sidebar's DOM style during the drag, so
// neither the page nor the tree re-renders per pointer move.
export function SidebarResizeHandle({
  sidebarRef,
}: SidebarResizeHandleProps): JSX.Element {
  const { t } = useBranchExplorerTranslation();
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<DragState | null>(null);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const sidebar = sidebarRef.current;
      if (!sidebar || e.button !== 0) return;
      // Stops the drag from starting a text selection across the page.
      e.preventDefault();
      const windowWidth = window.innerWidth;
      dragRef.current = {
        // The sidebar does not start at x=0 inside the host shell.
        left: sidebar.getBoundingClientRect().left,
        min: Math.ceil(windowWidth * MIN_WIDTH_FRACTION),
        max: Math.ceil(windowWidth * MAX_WIDTH_FRACTION),
      };
      // Capture keeps move/up events on the 2px handle once the pointer
      // leaves it, including over the graph pane.
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    },
    [sidebarRef]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const sidebar = sidebarRef.current;
      if (!drag || !sidebar) return;
      const width = Math.min(
        Math.max(drag.min, e.clientX - drag.left),
        drag.max
      );
      sidebar.style.width = `${width}px`;
    },
    [sidebarRef]
  );

  // Pointer-up releases capture implicitly; lostpointercapture also covers a
  // cancelled pointer (e.g. the window losing focus mid-drag).
  const endDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
  }, []);

  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);

  return (
    <div style={anchorStyle}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("page.resizeBranchListAriaLabel")}
        style={hovered || dragging ? handleActiveStyle : handleStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
      />
    </div>
  );
}
