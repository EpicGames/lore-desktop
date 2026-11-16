// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  CONTEXT_MENU_BACKGROUND,
  CONTEXT_MENU_DISABLED_TEXT,
  CONTEXT_MENU_ITEM_HOVER_BG,
} from "../../lib/menuTheme";
import { ContextMenuItem } from "../ContextMenuItem";

describe("ContextMenuItem", () => {
  it("renders its label and fires onClick", () => {
    const onClick = vi.fn();
    render(<ContextMenuItem onClick={onClick}>Archive Branch</ContextMenuItem>);

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    fireEvent.click(item);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire onClick when disabled", () => {
    const onClick = vi.fn();
    render(
      <ContextMenuItem onClick={onClick} disabled>
        Archive Branch
      </ContextMenuItem>
    );

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(item);
    expect(onClick).not.toHaveBeenCalled();
  });

  // The real `disabled` attribute stays off for the tooltip's sake, so tabIndex
  // is what keeps Tab off a disabled action.
  it("takes a disabled item out of the tab order", () => {
    render(
      <ContextMenuItem onClick={vi.fn()} disabled>
        Archive Branch
      </ContextMenuItem>
    );

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    expect(item.hasAttribute("disabled")).toBe(false);
    expect(item.tabIndex).toBe(-1);
  });

  it("leaves an enabled item tabbable", () => {
    render(<ContextMenuItem onClick={vi.fn()}>Archive Branch</ContextMenuItem>);

    expect(screen.getByRole("menuitem").tabIndex).toBe(0);
  });

  // The retired plugin expressed this as a `:hover`/`:focus-visible` CSS rule.
  // The plugin has no emotion, so hover is state-driven — same affordance, and
  // its absence was the visible half of the chrome regression.
  it("highlights on hover and on focus, and reverts on leave", () => {
    render(
      <ContextMenuItem onClick={vi.fn()}>Sync to Revision</ContextMenuItem>
    );
    const item = screen.getByRole("menuitem");

    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_BACKGROUND));

    fireEvent.mouseEnter(item);
    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_ITEM_HOVER_BG));

    fireEvent.mouseLeave(item);
    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_BACKGROUND));

    fireEvent.focus(item);
    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_ITEM_HOVER_BG));

    fireEvent.blur(item);
    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_BACKGROUND));
  });

  it("does not highlight a disabled item on hover", () => {
    render(
      <ContextMenuItem onClick={vi.fn()} disabled>
        Archive Branch
      </ContextMenuItem>
    );
    const item = screen.getByRole("menuitem");

    fireEvent.mouseEnter(item);

    expect(item.style.backgroundColor).toBe(hex(CONTEXT_MENU_BACKGROUND));
    expect(item.style.color).toBe(hex(CONTEXT_MENU_DISABLED_TEXT));
  });

  it("still exposes the item when a tooltip is supplied", () => {
    render(
      <ContextMenuItem
        onClick={vi.fn()}
        disabled
        tooltip="Can't archive a personal branch."
      >
        Archive Branch
      </ContextMenuItem>
    );

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");
  });
});

// jsdom normalizes inline colors to rgb().
function hex(value: string): string {
  const r = parseInt(value.slice(1, 3), 16);
  const g = parseInt(value.slice(3, 5), 16);
  const b = parseInt(value.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}
