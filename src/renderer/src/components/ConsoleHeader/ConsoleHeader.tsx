// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { TerminalIcon, themeVars } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import config from "@shared/config";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProcessMonitorConnected } from "../connected/ProcessMonitorConnected";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: spacing(0, 1.5),
  height: config.consoleHeightMinimized,
  background: themeVars.color.neutral[100],
  borderTop: `1px solid ${themeVars.color.neutral[400]}`,
  "&:hover": {
    background: themeVars.color.neutral[300],
  },
};

const consoleHeaderStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  flex: 1,
};

const terminalIconStyle: CssProps = {
  margin: themeVars.size.dimension[6],
};

export const ConsoleHeader = () => {
  const consoleRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    // Coalesce pointermove events to one IPC send per animation frame.
    // Native pointermove can fire far more often than the display refreshes,
    // so without batching we flood the main process with redundant resize
    // requests; rAF keeps the resize tracking the cursor at the frame rate.
    let frame: number | null = null;
    let pendingHeight: number | null = null;

    function flush() {
      frame = null;
      if (pendingHeight === null) return;
      window.api.setConsoleHeight(pendingHeight);
      pendingHeight = null;
    }

    function onPointerMove(e: PointerEvent) {
      if (!dragging) return;
      pendingHeight = Math.round(window.innerHeight - e.clientY);
      if (frame === null) {
        frame = window.requestAnimationFrame(flush);
      }
    }
    function onPointerUp(e: PointerEvent) {
      if (!dragging) return;
      setDragging(false);
      consoleRef.current?.releasePointerCapture(e.pointerId);
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [dragging]);

  const onDoubleClick = useCallback(() => {
    // The console view's own window height equals the current console height.
    // If it's expanded (taller than minimized), collapse it; otherwise expand.
    // Allow a 1px tolerance so a collapsed view that is laid out at
    // consoleHeightMinimized +/- 1 is still treated as collapsed (otherwise the
    // first double-click is misread as "expanded" and does nothing).
    const isExpanded = window.innerHeight > config.consoleHeightMinimized + 1;
    window.api.setConsoleHeight(
      isExpanded ? config.consoleHeightMinimized : config.consoleHeightMaximized
    );
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    setDragging(true);
    consoleRef.current?.setPointerCapture(e.pointerId);
  }, []);

  return (
    <div css={containerStyle}>
      <div
        ref={consoleRef}
        css={consoleHeaderStyle}
        style={{ cursor: dragging ? "grabbing" : "grab" }}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
      >
        <TerminalIcon size={16} css={terminalIconStyle} />
      </div>
      <ProcessMonitorConnected />
    </div>
  );
};
