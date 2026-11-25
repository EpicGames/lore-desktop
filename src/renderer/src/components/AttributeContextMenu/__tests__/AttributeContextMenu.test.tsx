// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AttributeContextMenu } from "../AttributeContextMenu";

const fireContextMenu = (target: Element, clientX = 10, clientY = 20) => {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

const MENU_WIDTH = 200;
const MENU_HEIGHT = 150;

const renderMenu = (
  getAnchor?: React.ComponentProps<typeof AttributeContextMenu>["getAnchor"]
) =>
  render(
    <>
      <input aria-label="unrelated" />
      <div data-menu-item="row-1">
        <span>row label</span>
      </div>
      <AttributeContextMenu
        attributeName="data-menu-item"
        getAnchor={getAnchor}
      >
        {({ attributeValue, x, y }) => (
          <div role="menu" style={{ position: "fixed", top: y, left: x }}>
            {attributeValue}
          </div>
        )}
      </AttributeContextMenu>
    </>
  );

const menuPosition = () => {
  const { top, left } = screen.getByRole("menu").style;
  return { top, left };
};

describe("AttributeContextMenu", () => {
  let contextMenuRoot: HTMLDivElement;

  beforeEach(() => {
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(1000);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return this.getAttribute("role") === "menu"
          ? new DOMRect(0, 0, MENU_WIDTH, MENU_HEIGHT)
          : new DOMRect(900, 10, 80, 30);
      }
    );
    contextMenuRoot = document.createElement("div");
    contextMenuRoot.id = "context-menu-root";
    document.body.appendChild(contextMenuRoot);
  });

  afterEach(() => {
    cleanup();
    contextMenuRoot.remove();
    vi.restoreAllMocks();
  });

  it("leaves the native context menu alone on unrelated elements", () => {
    renderMenu();

    const event = fireContextMenu(screen.getByLabelText("unrelated"));

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens the menu and prevents the native one on a matching target", () => {
    renderMenu();

    const event = fireContextMenu(screen.getByText("row label"));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole("menu").textContent).toBe("row-1");
  });

  it("opens at the cursor when the menu fits", () => {
    renderMenu();

    fireContextMenu(screen.getByText("row label"), 100, 120);

    expect(menuPosition()).toEqual({ top: "120px", left: "100px" });
  });

  it("flips above and left of the cursor in the bottom-right corner", () => {
    renderMenu();

    fireContextMenu(screen.getByText("row label"), 990, 790);

    expect(menuPosition()).toEqual({
      top: `${790 - MENU_HEIGHT}px`,
      left: `${990 - MENU_WIDTH}px`,
    });
  });

  it("keeps the menu above the console strip below #root", () => {
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    const rectSpy = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    const defaultRect = rectSpy.getMockImplementation()!;
    rectSpy.mockImplementation(function (this: HTMLElement) {
      return this.id === "root"
        ? new DOMRect(0, 0, 1000, 770)
        : defaultRect.call(this);
    });
    renderMenu();

    // Fits the 800px window, but runs 20px past #root's bottom at 770.
    fireContextMenu(screen.getByText("row label"), 100, 640);

    expect(menuPosition()).toEqual({
      top: `${640 - MENU_HEIGHT}px`,
      left: "100px",
    });
    root.remove();
  });

  it("re-places the menu when reopened at a different position", () => {
    renderMenu();
    const row = screen.getByText("row label");

    fireContextMenu(row, 990, 790);
    fireContextMenu(row, 100, 120);

    expect(menuPosition()).toEqual({ top: "120px", left: "100px" });
  });

  it("places against a custom anchor box", () => {
    renderMenu((_event, target) => {
      const rect = target.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
      };
    });

    fireContextMenu(screen.getByText("row label"), 950, 20);

    // Anchor 900..980 x 10..40: right edges align, opens below.
    expect(menuPosition()).toEqual({ top: "40px", left: "780px" });
  });
});
