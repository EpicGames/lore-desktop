// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GraphViewport } from "./GraphViewport";

import type { IViewportDimensions } from "../../types/types";
import type { IBranchStateController } from "../../utils/graph/branchStateController";

const graphProps = vi.hoisted(() => ({
  fit: null as
    | ((
        node: { x: number; y: number } | null,
        options?: { animate?: boolean }
      ) => void | Promise<boolean | void>)
    | null,
  controller: null as IBranchStateController | null,
  setBounds: null as
    | ((bounds: {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
      }) => void)
    | null,
}));

vi.mock("../RevisionsGraphConnected/RevisionsGraphConnected", async () => {
  const { useContext } = await import("react");
  const { BranchStateControllerContext } =
    await import("./BranchStateControllerContext");
  return {
    RevisionsGraphConnected: ({
      viewportDimensions,
      fitNodesInViewport,
      setGraphBounds,
    }: {
      setGraphBounds: typeof graphProps.setBounds;
      viewportDimensions: IViewportDimensions;
      fitNodesInViewport: typeof graphProps.fit;
    }) => {
      graphProps.fit = fitNodesInViewport;
      graphProps.setBounds = setGraphBounds;
      const controller = useContext(BranchStateControllerContext);
      graphProps.controller = controller;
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

  it("fitNodesInViewport(null) cancels an animated pan in flight and leaves the transform alone", async () => {
    const { container } = render(
      <GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />
    );
    const transformOf = () =>
      container.querySelector("g[transform]")?.getAttribute("transform");
    const before = transformOf();

    let pan: Promise<boolean | void> = Promise.resolve();
    act(() => {
      pan = Promise.resolve(
        graphProps.fit?.({ x: 5000, y: 0 }, { animate: true })
      );
    });
    let result: boolean | void = true;
    void pan.then((value) => {
      result = value;
    });
    act(() => {
      graphProps.fit?.(null);
    });
    await act(async () => {
      await pan;
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result).toBe(false);
    expect(transformOf()).toBe(before);
  });
  describe("running branch pulse", () => {
    const startPulse = (container: HTMLElement) => {
      act(() => {
        graphProps.setBounds?.({ minX: 0, maxX: 2000, minY: 0, maxY: 0 });
      });
      const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      container.querySelector("svg")?.appendChild(el);
      graphProps.controller?.register("b1", "nodes", el);
      act(() => {
        graphProps.controller?.pulse("b1");
      });
      expect(el.hasAttribute("data-pulse")).toBe(true);
      return el;
    };

    it("a user-initiated zoom start stops it at once and still reports userInitiated to the host", () => {
      const onInteractionStart = vi.fn();
      const { container } = render(
        <GraphViewport
          onMenuStateChange={vi.fn()}
          onFocus={vi.fn()}
          viewportCallbacks={{ onInteractionStart }}
        />
      );
      const el = startPulse(container);

      act(() => {
        container.firstElementChild?.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            deltaY: 100,
            clientX: 100,
            clientY: 50,
          })
        );
      });

      expect(onInteractionStart).toHaveBeenCalledWith(true);
      expect(el.hasAttribute("data-pulse")).toBe(false);
    });

    it("programmatic transforms leave it running", async () => {
      const onInteractionStart = vi.fn();
      const { container } = render(
        <GraphViewport
          onMenuStateChange={vi.fn()}
          onFocus={vi.fn()}
          viewportCallbacks={{ onInteractionStart }}
        />
      );
      const el = startPulse(container);

      let pan: Promise<boolean | void> = Promise.resolve();
      act(() => {
        pan = Promise.resolve(
          graphProps.fit?.({ x: 5000, y: 0 }, { animate: true })
        );
      });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(el.hasAttribute("data-pulse")).toBe(true);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      await act(async () => {
        await pan;
      });
      expect(el.hasAttribute("data-pulse")).toBe(true);
      act(() => {
        graphProps.fit?.({ x: 100, y: 0 });
      });

      expect(el.hasAttribute("data-pulse")).toBe(true);
      expect(onInteractionStart).toHaveBeenCalled();
      expect(onInteractionStart).not.toHaveBeenCalledWith(true);
    });

    it("a user gesture during an animated pan settles it as cancelled, so the focus never pulses afterwards", async () => {
      const { container } = render(
        <GraphViewport onMenuStateChange={vi.fn()} onFocus={vi.fn()} />
      );
      act(() => {
        graphProps.setBounds?.({ minX: 0, maxX: 2000, minY: 0, maxY: 0 });
      });
      const pulse = vi.spyOn(
        graphProps.controller as IBranchStateController,
        "pulse"
      );
      let result: boolean | void | null = null;
      act(() => {
        void Promise.resolve(
          graphProps.fit?.({ x: 5000, y: 0 }, { animate: true })
        ).then((completed) => {
          result = completed;
          if (completed !== false) graphProps.controller?.pulse("b1");
        });
      });
      act(() => {
        vi.advanceTimersByTime(100);
        container.firstElementChild?.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            deltaY: 100,
            clientX: 100,
            clientY: 50,
          })
        );
      });
      await act(async () => {
        vi.advanceTimersByTime(1000);
        await Promise.resolve();
      });

      expect(result).toBe(false);
      expect(pulse).not.toHaveBeenCalled();
    });
  });
});
