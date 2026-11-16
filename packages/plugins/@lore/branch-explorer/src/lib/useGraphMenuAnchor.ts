// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useCallback, useRef, type MouseEvent, type RefObject } from "react";

import type { Bounds, Point } from "./clampMenuPosition";

export interface GraphMenuAnchor {
  readonly point: Point;
  readonly bounds: Bounds;
}

export interface GraphMenuAnchorApi {
  readonly paneRef: RefObject<HTMLDivElement | null>;
  readonly onClickCapture: (event: MouseEvent) => void;
  readonly onContextMenuCapture: (event: MouseEvent) => void;
  readonly readAnchor: () => GraphMenuAnchor;
}

const ORIGIN: Point = { x: 0, y: 0 };

// The visualizer hands onMenuTrigger a ClickContext but no event, and positions
// its own wrapper with container-relative coordinates that are wrong once the
// graph is offset from the window. Recording the triggering event here gives
// the menus viewport coordinates to place themselves at.
//
// Both trigger types are covered: nodes fire onClick, labels and edges fire
// onContextMenu. React runs an ancestor's capture handler before the target's
// bubble handler, so the point is always the event that goes on to reach
// triggerMenu. Everything is ref-backed because onMenuTrigger is
// useCallback-stable and must stay that way.
export function useGraphMenuAnchor(): GraphMenuAnchorApi {
  const paneRef = useRef<HTMLDivElement | null>(null);
  const pointRef = useRef<Point>(ORIGIN);

  const record = useCallback((event: MouseEvent): void => {
    pointRef.current = { x: event.clientX, y: event.clientY };
  }, []);

  const readAnchor = useCallback((): GraphMenuAnchor => {
    const rect = paneRef.current?.getBoundingClientRect();
    return {
      point: pointRef.current,
      bounds: rect
        ? {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }
        : {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight,
          },
    };
  }, []);

  return {
    paneRef,
    onClickCapture: record,
    onContextMenuCapture: record,
    readAnchor,
  };
}
