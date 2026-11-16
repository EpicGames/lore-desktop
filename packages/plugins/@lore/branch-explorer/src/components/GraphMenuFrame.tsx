// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type ReactNode,
} from "react";

import { clampMenuPosition } from "../lib/clampMenuPosition";

import type { Point } from "../lib/clampMenuPosition";
import type { GraphMenuAnchor } from "../lib/useGraphMenuAnchor";

// The visualizer positions its portal wrapper with coordinates measured against
// the graph container but applied in document.body's space; in-process those
// differ by the host chrome, so the wrapper lands up and left of the cursor.
//
// This frame is `fixed`, so it ignores that wrapper's offset entirely and
// places itself in viewport coordinates. It deliberately does NOT portal: the
// package dismisses the menu on any mousedown the wrapper does not contain, so
// leaving the subtree would make clicks inside the menu close it.
//
// Fixed positioning holds because nothing in the ancestor chain (the wrapper,
// body, html, or the EDS theme class) sets transform/filter/perspective/
// will-change/contain/backdrop-filter, which are what would establish a
// containing block and re-anchor it.
const baseStyle: CSSProperties = {
  position: "fixed",
  zIndex: 1,
};

export interface GraphMenuFrameProps {
  readonly readAnchor: () => GraphMenuAnchor;
  readonly children: ReactNode;
}

export function GraphMenuFrame({
  readAnchor,
  children,
}: GraphMenuFrameProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Point>(() => readAnchor().point);

  // Measured before paint: the clamp needs the rendered size, and doing it in
  // an effect that runs after paint would show the menu at the unclamped spot
  // for a frame.
  useLayoutEffect(() => {
    const place = (): void => {
      const el = ref.current;
      if (!el) return;
      const { width, height } = el.getBoundingClientRect();
      // Re-read rather than close over: a resize moves the graph pane, so the
      // bounds from when the menu opened no longer describe it.
      const { point, bounds } = readAnchor();
      setPosition(clampMenuPosition(point, { width, height }, bounds));
    };

    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [readAnchor]);

  return (
    <div
      ref={ref}
      data-testid="graph-menu-frame"
      style={{ ...baseStyle, left: position.x, top: position.y }}
    >
      {children}
    </div>
  );
}
