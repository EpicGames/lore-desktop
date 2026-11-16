// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { useEscapeToClose } from "../useEscapeToClose";
import { useFocusTrap } from "../useFocusTrap";

function EscapeHarness({ onClose }: { onClose: () => void }): JSX.Element {
  useEscapeToClose(onClose);
  return <div>menu</div>;
}

// Mirrors ContextMenuItem: aria-disabled only, no real `disabled` attribute.
function TrapHarness({
  itemCount,
  disabledIndexes = [],
}: {
  itemCount: number;
  disabledIndexes?: readonly number[];
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  return (
    <div ref={ref}>
      {Array.from({ length: itemCount }, (_, i) => {
        const disabled = disabledIndexes.includes(i);
        return (
          <button
            key={i}
            role="menuitem"
            type="button"
            aria-disabled={disabled || undefined}
            tabIndex={disabled ? -1 : undefined}
          >
            {`item-${i}`}
          </button>
        );
      })}
    </div>
  );
}

describe("useEscapeToClose", () => {
  it("fires onClose on Escape", () => {
    const onClose = vi.fn();
    render(<EscapeHarness onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const onClose = vi.fn();
    render(<EscapeHarness onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Enter" });

    expect(onClose).not.toHaveBeenCalled();
  });

  it("stops listening once unmounted", () => {
    const onClose = vi.fn();
    const { unmount } = render(<EscapeHarness onClose={onClose} />);

    unmount();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("useFocusTrap", () => {
  it("pulls focus to the first item when focus is outside the container", () => {
    render(<TrapHarness itemCount={2} />);

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByText("item-0"));
  });

  it("wraps from the last item back to the first", () => {
    render(<TrapHarness itemCount={2} />);
    const last = screen.getByText("item-1");
    last.focus();

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByText("item-0"));
  });

  it("wraps backwards from the first item to the last", () => {
    render(<TrapHarness itemCount={2} />);
    const first = screen.getByText("item-0");
    first.focus();

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });

    expect(document.activeElement).toBe(screen.getByText("item-1"));
  });

  // The revision popover renders no actions on an already-synced revision, so
  // the trap must not hijack Tab when there is nothing to focus.
  it("does nothing when the container holds no menu items", () => {
    render(<TrapHarness itemCount={0} />);
    const before = document.activeElement;

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(before);
  });

  it("treats an aria-disabled item as absent when wrapping", () => {
    render(<TrapHarness itemCount={3} disabledIndexes={[2]} />);
    screen.getByText("item-1").focus();

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByText("item-0"));
  });

  it("never focuses an aria-disabled item", () => {
    render(<TrapHarness itemCount={2} disabledIndexes={[0]} />);

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByText("item-1"));
  });

  it("leaves Tab alone when every item is aria-disabled", () => {
    render(<TrapHarness itemCount={1} disabledIndexes={[0]} />);
    const before = document.activeElement;

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(before);
  });

  it("returns focus to the opener when the menu unmounts", () => {
    render(
      <button type="button" data-testid="opener">
        opener
      </button>
    );
    const opener = screen.getByTestId("opener");
    opener.focus();

    const trap = render(<TrapHarness itemCount={2} />);
    screen.getByText("item-0").focus();
    trap.unmount();

    expect(document.activeElement).toBe(opener);
  });

  it("leaves focus alone when it has already moved outside the menu", () => {
    render(
      <>
        <button type="button" data-testid="opener">
          opener
        </button>
        <button type="button" data-testid="elsewhere">
          elsewhere
        </button>
      </>
    );
    screen.getByTestId("opener").focus();

    const trap = render(<TrapHarness itemCount={2} />);
    const elsewhere = screen.getByTestId("elsewhere");
    elsewhere.focus();
    trap.unmount();

    expect(document.activeElement).toBe(elsewhere);
  });
});
