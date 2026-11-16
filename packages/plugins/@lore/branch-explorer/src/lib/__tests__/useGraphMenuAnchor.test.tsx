// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import {
  useGraphMenuAnchor,
  type GraphMenuAnchor,
} from "../useGraphMenuAnchor";

const PANE_RECT = { left: 450, top: 300, width: 1000, height: 800 };

let captured: {
  readAnchor: () => GraphMenuAnchor;
  identities: Array<{
    readAnchor: unknown;
    onClickCapture: unknown;
    onContextMenuCapture: unknown;
  }>;
};

function Harness(): JSX.Element {
  const { paneRef, onClickCapture, onContextMenuCapture, readAnchor } =
    useGraphMenuAnchor();
  const renders = useRef(0);
  renders.current += 1;

  captured.readAnchor = readAnchor;
  captured.identities.push({
    readAnchor,
    onClickCapture,
    onContextMenuCapture,
  });

  return (
    <div
      data-testid="pane"
      ref={paneRef}
      onClickCapture={onClickCapture}
      onContextMenuCapture={onContextMenuCapture}
    >
      <button type="button" data-testid="node">
        node
      </button>
    </div>
  );
}

function renderHarness() {
  captured = {
    readAnchor: () => ({ point: { x: 0, y: 0 }, bounds: PANE_RECT }),
    identities: [],
  };
  const utils = render(<Harness />);
  const pane = screen.getByTestId("pane");
  pane.getBoundingClientRect = () =>
    ({ ...PANE_RECT, right: 1450, bottom: 1100 }) as DOMRect;
  return utils;
}

describe("useGraphMenuAnchor", () => {
  it("records the coordinates of a left click on a descendant", () => {
    renderHarness();

    fireEvent.click(screen.getByTestId("node"), { clientX: 640, clientY: 512 });

    expect(captured.readAnchor().point).toEqual({ x: 640, y: 512 });
  });

  // Labels and edges trigger on contextmenu, which is a different native event
  // from click — recording only one of the two would leave the branch menu
  // anchored to whatever stale point the last node click left behind.
  it("records the coordinates of a right click on a descendant", () => {
    renderHarness();

    fireEvent.contextMenu(screen.getByTestId("node"), {
      clientX: 700,
      clientY: 480,
    });

    expect(captured.readAnchor().point).toEqual({ x: 700, y: 480 });
  });

  // d3-zoom swallows the trusted contextmenu and re-dispatches a synthetic one
  // at the release position, so the pane sees more than one event per
  // right-click. Last write wins, and the last is the one that reaches
  // triggerMenu.
  it("keeps the most recent event's coordinates", () => {
    renderHarness();
    const node = screen.getByTestId("node");

    fireEvent.click(node, { clientX: 100, clientY: 100 });
    fireEvent.contextMenu(node, { clientX: 222, clientY: 333 });

    expect(captured.readAnchor().point).toEqual({ x: 222, y: 333 });
  });

  it("reads the pane rect as the clamping bounds", () => {
    renderHarness();

    fireEvent.click(screen.getByTestId("node"), { clientX: 640, clientY: 512 });

    expect(captured.readAnchor().bounds).toEqual(PANE_RECT);
  });

  // onMenuTrigger is deliberately useCallback-stable; a handler or reader that
  // changed identity per render would defeat that through the delegation.
  it("returns identity-stable members across re-renders", () => {
    const { rerender } = renderHarness();
    fireEvent.click(screen.getByTestId("node"), { clientX: 1, clientY: 2 });
    rerender(<Harness />);

    const [first] = captured.identities;
    const last = captured.identities[captured.identities.length - 1];
    expect(captured.identities.length).toBeGreaterThan(1);
    expect(last.readAnchor).toBe(first.readAnchor);
    expect(last.onClickCapture).toBe(first.onClickCapture);
    expect(last.onContextMenuCapture).toBe(first.onContextMenuCapture);
  });
});
