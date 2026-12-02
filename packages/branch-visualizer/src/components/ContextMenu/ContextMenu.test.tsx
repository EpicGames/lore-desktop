// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ContextMenu } from "./ContextMenu";
import { ClickContextType } from "../../types/contextMenu";

import type { MenuState } from "../../types/contextMenu";

const NATURAL_WIDTH = 345;
const NATURAL_HEIGHT = 500;

const makeMenuState = (clientX: number, clientY: number): MenuState => ({
  context: {
    type: ClickContextType.BRANCH_LABEL,
    branchId: "b1",
    branchName: "b1",
    isRevealedArchived: false,
    isPersonalBranch: false,
    isCurrentBranch: false,
    isTrackedBranch: false,
    isDefaultBranch: false,
    isSameEffectiveBranch: false,
    hasCurrentUserPendingChanges: false,
    isViewedBranch: false,
    viewBranch: () => {},
  },
  clientX,
  clientY,
  content: "menu-content",
});

const setViewport = (width: number, height: number) => {
  Object.defineProperty(window, "innerWidth", {
    value: width,
    configurable: true,
  });
  Object.defineProperty(window, "innerHeight", {
    value: height,
    configurable: true,
  });
};

interface IMeasureSnapshot {
  maxWidth: string;
  maxHeight: string;
  visibility: string;
  left: string;
  top: string;
}

const renderWithMeasurement = (menuState: MenuState) => {
  const menuRef: React.RefObject<HTMLDivElement | null> = { current: null };
  const atMeasureTime: { value: IMeasureSnapshot | null } = { value: null };

  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this === menuRef.current) {
      atMeasureTime.value = {
        maxWidth: this.style.maxWidth,
        maxHeight: this.style.maxHeight,
        visibility: this.style.visibility,
        left: this.style.left,
        top: this.style.top,
      };
      return {
        width: NATURAL_WIDTH,
        height: NATURAL_HEIGHT,
        top: 0,
        left: 0,
        right: NATURAL_WIDTH,
        bottom: NATURAL_HEIGHT,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    }
    return original.call(this);
  };

  try {
    render(
      <ContextMenu menuState={menuState} onClose={() => {}} menuRef={menuRef} />
    );
    return { menuElement: menuRef.current, atMeasureTime: atMeasureTime.value };
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original;
  }
};

describe("ContextMenu", () => {
  it("measures uncapped, hidden and away from the anchor, then applies the resolved placement", () => {
    setViewport(1000, 800);

    const { menuElement, atMeasureTime } = renderWithMeasurement(
      makeMenuState(900, 700)
    );

    expect(atMeasureTime).not.toBeNull();
    expect(atMeasureTime?.visibility).toBe("hidden");
    expect(atMeasureTime?.maxWidth).toBe("");
    expect(atMeasureTime?.maxHeight).toBe("");
    expect(atMeasureTime?.left).toBe("0px");
    expect(atMeasureTime?.top).toBe("0px");

    expect(menuElement).not.toBeNull();
    expect(menuElement?.style.position).toBe("fixed");
    expect(menuElement?.style.visibility).toBe("visible");
    expect(menuElement?.style.left).toBe("555px");
    expect(menuElement?.style.top).toBe("200px");
    expect(menuElement?.style.maxWidth).toBe("");
    expect(menuElement?.style.maxHeight).toBe("");
  });

  it("caps and pins the menu when the viewport is smaller than the menu", () => {
    setViewport(200, 300);

    const { menuElement } = renderWithMeasurement(makeMenuState(100, 150));

    expect(menuElement?.style.left).toBe("8px");
    expect(menuElement?.style.top).toBe("8px");
    expect(menuElement?.style.maxWidth).toBe("184px");
    expect(menuElement?.style.maxHeight).toBe("284px");
  });
});
