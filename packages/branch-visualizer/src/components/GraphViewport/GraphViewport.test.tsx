// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GraphViewport } from "./GraphViewport";

import type { IViewportDimensions } from "../../types/types";

vi.mock("../RevisionsGraphConnected/RevisionsGraphConnected", async () => {
  const { useContext } = await import("react");
  const { BranchStateControllerContext } =
    await import("./BranchStateControllerContext");
  return {
    RevisionsGraphConnected: ({
      viewportDimensions,
    }: {
      viewportDimensions: IViewportDimensions;
    }) => {
      const controller = useContext(BranchStateControllerContext);
      return (
        <g
          data-testid="revisions-graph"
          data-width={viewportDimensions.width}
          data-height={viewportDimensions.height}
          data-controller={controller ? "present" : "missing"}
        />
      );
    },
  };
});
vi.mock("../DateAxisConnected/DateAxisConnected", () => ({
  DateAxisConnected: () => null,
}));
vi.mock("../RevisionsGraphConnected/BranchTooltip", () => ({
  BranchTooltip: () => null,
}));
vi.mock("./ZoomControls", () => ({ ZoomControls: () => null }));

const observers: Array<{
  callback: ResizeObserverCallback;
  targets: Element[];
}> = [];

class TestResizeObserver {
  private readonly entry: {
    callback: ResizeObserverCallback;
    targets: Element[];
  };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, targets: [] };
    observers.push(this.entry);
  }
  observe(target: Element): void {
    this.entry.targets.push(target);
  }
  unobserve(): void {
    // no-op
  }
  disconnect(): void {
    this.entry.targets = [];
  }
}

let containerSize = { width: 800, height: 600 };

// Resizes the measured box and notifies every observer watching an element,
// which is what a neighbouring panel resize looks like from inside the viewport.
function resizeContainer(width: number, height: number): void {
  containerSize = { width, height };
  for (const { callback, targets } of observers) {
    if (targets.length === 0) continue;
    callback([], {} as ResizeObserver);
  }
}

function renderedDimensions(): { width: string | null; height: string | null } {
  const graph = screen.getByTestId("revisions-graph");
  return {
    width: graph.getAttribute("data-width"),
    height: graph.getAttribute("data-height"),
  };
}

describe("GraphViewport dimensions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    observers.length = 0;
    containerSize = { width: 800, height: 600 };
    vi.stubGlobal("ResizeObserver", TestResizeObserver);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        ({
          ...containerSize,
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: containerSize.width,
          bottom: containerSize.height,
        }) as DOMRect
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("provides a non-null branch state controller to the graph", () => {
    render(<GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />);
    expect(
      screen.getByTestId("revisions-graph").getAttribute("data-controller")
    ).toBe("present");
  });

  it("reports a left click on the bare canvas as a background click and ignores clicks on graph content or with other buttons", () => {
    const onBackgroundClick = vi.fn();
    const { container } = render(
      <GraphViewport
        onMenuStateChange={vi.fn()}
        onFocus={vi.fn()}
        onBackgroundClick={onBackgroundClick}
      />
    );
    const svg = container.querySelector("svg") as SVGSVGElement;

    fireEvent.click(svg, { button: 0 });
    expect(onBackgroundClick).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("revisions-graph"), { button: 0 });
    fireEvent.click(svg, { button: 2 });
    expect(onBackgroundClick).toHaveBeenCalledTimes(1);
  });

  it("re-measures when the container resizes without a window resize", () => {
    render(<GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />);
    expect(renderedDimensions()).toEqual({ width: "800", height: "600" });

    act(() => {
      resizeContainer(1100, 600);
      vi.advanceTimersByTime(250);
    });

    expect(renderedDimensions()).toEqual({ width: "1100", height: "600" });
  });

  it("throttles a burst of resizes and settles on the latest size", () => {
    render(<GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />);

    act(() => {
      resizeContainer(900, 600);
      resizeContainer(1000, 600);
      resizeContainer(1200, 600);
    });
    // Leading edge only; the rest of the burst waits for the trailing call.
    expect(renderedDimensions()).toEqual({ width: "900", height: "600" });

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(renderedDimensions()).toEqual({ width: "1200", height: "600" });
  });

  it("stops observing on unmount and drops a pending throttled measurement", () => {
    const { unmount } = render(
      <GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />
    );
    act(() => {
      resizeContainer(900, 600);
      resizeContainer(1000, 600);
    });
    unmount();
    const measure = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    measure.mockClear();
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(observers.every(({ targets }) => targets.length === 0)).toBe(true);
    expect(measure).not.toHaveBeenCalled();
  });

  it("keeps the last real size while the container is hidden (0×0)", () => {
    render(<GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />);

    act(() => {
      resizeContainer(0, 0);
      vi.advanceTimersByTime(250);
    });
    expect(renderedDimensions()).toEqual({ width: "800", height: "600" });

    act(() => {
      resizeContainer(950, 500);
      vi.advanceTimersByTime(250);
    });
    expect(renderedDimensions()).toEqual({ width: "950", height: "500" });
  });
});
