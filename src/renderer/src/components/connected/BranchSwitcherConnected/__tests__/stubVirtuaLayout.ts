// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach } from "vitest";

// jsdom does no layout: it has no ResizeObserver and offsetParent is always
// null, so virtua measures a zero-height viewport and renders no rows. This
// reports a fixed viewport and row height so the real Virtualizer windows.
export const stubVirtuaLayout = ({
  viewportHeight,
  rowHeight,
}: {
  viewportHeight: number;
  rowHeight: number;
}) => {
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetParent"
  );
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get() {
        return this.parentElement;
      },
    });

    globalThis.ResizeObserver = class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) {
        // Rows sit inside virtua's size-contained container; anything else
        // observed is the scroll viewport.
        const isRow = (
          target.parentElement as HTMLElement | null
        )?.style.contain
          ?.split(" ")
          .includes("size");
        const height = isRow ? rowHeight : viewportHeight;
        this.callback(
          [
            {
              target,
              contentRect: { height, width: 260 } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          this as unknown as ResizeObserver
        );
      }
      unobserve(): void {
        // jsdom stub: nothing observed to release.
      }
      disconnect(): void {
        // jsdom stub: nothing observed to release.
      }
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, "offsetParent", original);
    }
    globalThis.ResizeObserver = originalResizeObserver;
  });
};
