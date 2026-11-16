// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GraphMenuFrame } from "../GraphMenuFrame";

const PANE = { left: 450, top: 300, width: 1000, height: 800 };
const MENU = { width: 345, height: 200 };

// jsdom has no layout, so the frame measures as 0x0 unless stubbed.
function stubMenuSize(size: { width: number; height: number }): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    ...size,
    left: 0,
    top: 0,
    right: size.width,
    bottom: size.height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

function renderFrame(point: { x: number; y: number }) {
  render(
    <GraphMenuFrame readAnchor={() => ({ point, bounds: PANE })}>
      <div>menu body</div>
    </GraphMenuFrame>
  );
  return screen.getByTestId("graph-menu-frame");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GraphMenuFrame", () => {
  it("anchors its top-left at the click point when the menu fits", () => {
    stubMenuSize(MENU);

    const frame = renderFrame({ x: 700, y: 500 });

    expect(frame.style.position).toBe("fixed");
    expect(frame.style.left).toBe("700px");
    expect(frame.style.top).toBe("500px");
  });

  it("shifts back inside the pane's right edge", () => {
    stubMenuSize(MENU);

    const frame = renderFrame({ x: 1400, y: 500 });

    // pane right (1450) - menu width (345)
    expect(frame.style.left).toBe("1105px");
  });

  it("shifts back inside the pane's bottom edge", () => {
    stubMenuSize(MENU);

    const frame = renderFrame({ x: 700, y: 1050 });

    // pane bottom (1100) - menu height (200)
    expect(frame.style.top).toBe("900px");
  });

  it("floors at the pane origin rather than the window origin", () => {
    stubMenuSize(MENU);

    const frame = renderFrame({ x: 10, y: 20 });

    expect(frame.style.left).toBe("450px");
    expect(frame.style.top).toBe("300px");
  });

  // The frame must stay a DOM descendant of the visualizer's
  // wrapper, because that package closes the menu on any mousedown whose
  // target the wrapper does not contain. A portal here would make every click
  // inside our own menu read as "outside" and break the actions.
  it("renders in place rather than portalling elsewhere", () => {
    stubMenuSize(MENU);
    const { container } = render(
      <div data-testid="wrapper">
        <GraphMenuFrame
          readAnchor={() => ({ point: { x: 700, y: 500 }, bounds: PANE })}
        >
          <div>menu body</div>
        </GraphMenuFrame>
      </div>
    );

    const wrapper = container.querySelector('[data-testid="wrapper"]');
    const frame = screen.getByTestId("graph-menu-frame");
    expect(wrapper?.contains(frame)).toBe(true);
    expect(document.body.contains(frame)).toBe(true);
  });

  it("renders its children", () => {
    stubMenuSize(MENU);
    renderFrame({ x: 700, y: 500 });

    expect(screen.getByText("menu body")).toBeTruthy();
  });

  // Bounds are re-read rather than reused: a resize moves and resizes the graph
  // pane, so the values captured when the menu opened no longer describe it.
  it("re-clamps against fresh pane bounds on resize", () => {
    stubMenuSize(MENU);
    let bounds = PANE;
    render(
      <GraphMenuFrame
        readAnchor={() => ({ point: { x: 1400, y: 500 }, bounds })}
      >
        <div>menu body</div>
      </GraphMenuFrame>
    );
    const frame = screen.getByTestId("graph-menu-frame");
    expect(frame.style.left).toBe("1105px");

    bounds = { ...PANE, width: 600 };
    fireEvent(window, new Event("resize"));

    // pane right (450 + 600) - menu width (345)
    expect(frame.style.left).toBe("705px");
  });

  it("stops re-clamping once unmounted", () => {
    stubMenuSize(MENU);
    const readAnchor = vi.fn(() => ({
      point: { x: 700, y: 500 },
      bounds: PANE,
    }));
    const { unmount } = render(
      <GraphMenuFrame readAnchor={readAnchor}>
        <div>menu body</div>
      </GraphMenuFrame>
    );
    unmount();
    readAnchor.mockClear();

    fireEvent(window, new Event("resize"));

    expect(readAnchor).not.toHaveBeenCalled();
  });
});
