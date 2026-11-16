// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, renderHook } from "@testing-library/react";
import { zoomTransform } from "d3-zoom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { scriptedPan } from "./scriptedPan.js";
import { useViewport } from "../../utils/hooks/useViewport";

import type { ZoomTransform } from "d3-zoom";
import type { MutableRefObject } from "react";

const WIDTH = 800;
const HEIGHT = 600;
const FOCUS = { x: 4000, y: 3000 };
const FITTED = { x: WIDTH / 2 - FOCUS.x, y: HEIGHT / 2 - FOCUS.y, k: 1 };
const PAN_FRAMES = 60;
const WHEEL_TICKS = 5;
// d3-zoom's default wheelDelay: a wheel gesture ends on a timer this long after the last tick.
const WHEEL_IDLE_MS = 150;

const mockRect = (element: Element) => {
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: WIDTH,
      height: HEIGHT,
    }),
  });
};

const setup = () => {
  const container = document.createElement("div");
  mockRect(container);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  mockRect(svg);
  container.appendChild(svg);
  document.body.appendChild(container);

  const { result, rerender } = renderHook(({ svgRef }) => useViewport(svgRef), {
    initialProps: { svgRef: { current: svg } },
  });
  act(() => {
    (result.current.containerRef as MutableRefObject<HTMLDivElement>).current =
      container;
  });
  rerender({ svgRef: { current: svg } });
  act(() => {
    result.current.setGraphBounds({ minX: 0, maxX: 8000, minY: 0, maxY: 6000 });
  });
  return { container, svg, result };
};

const asPlain = (t: ZoomTransform) => ({ x: t.x, y: t.y, k: t.k });

describe("scriptedPan", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("with a wide graph bounds and a mocked client rect, the refit callback runs first and the hook returns to the initial transform, then the pan changes the translate, every out tick lowers the scale and every in tick raises it back", async () => {
    const { container, svg, result } = setup();
    act(() => {
      result.current.fitToViewport(FOCUS);
    });
    act(() => {
      result.current.zoomOut();
    });
    expect(result.current.viewport.scale).toBeLessThan(1);

    const samples: { x: number; y: number; k: number }[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      samples.push(asPlain(zoomTransform(container)));
      cb(0);
      return samples.length;
    });

    const refit = vi.fn(() => result.current.fitToViewport(FOCUS));
    await act(async () => {
      await scriptedPan(svg, refit);
      // Let the wheel gesture end here: if its timer outlives the test file, the
      // "end" handler sets React state after the jsdom window is torn down.
      await new Promise((resolve) => setTimeout(resolve, WHEEL_IDLE_MS));
    });

    expect(refit).toHaveBeenCalledTimes(1);
    expect(samples).toHaveLength(2 + PAN_FRAMES + WHEEL_TICKS * 2 + 1);
    expect(samples[0]).toEqual(FITTED);

    const afterPan = samples[2 + PAN_FRAMES];
    expect(afterPan).toEqual({
      x: FITTED.x + PAN_FRAMES * 10,
      y: FITTED.y,
      k: 1,
    });

    const outTicks = samples.slice(
      3 + PAN_FRAMES,
      3 + PAN_FRAMES + WHEEL_TICKS
    );
    let previous = afterPan.k;
    for (const sample of outTicks) {
      expect(sample.k).toBeLessThan(previous);
      previous = sample.k;
    }

    const inTicks = samples.slice(3 + PAN_FRAMES + WHEEL_TICKS);
    expect(inTicks).toHaveLength(WHEEL_TICKS);
    for (const sample of inTicks) {
      expect(sample.k).toBeGreaterThan(previous);
      previous = sample.k;
    }
    expect(previous).toBeCloseTo(1, 6);
    expect(result.current.viewport.scale).toBeCloseTo(1, 6);
  });
});
