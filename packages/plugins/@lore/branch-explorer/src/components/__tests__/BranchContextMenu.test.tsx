// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BranchContextMenu } from "../BranchContextMenu";

import type { BranchInfo } from "../buildBranchTree";

// An open EDS (Radix) Tooltip measures itself with ResizeObserver; jsdom
// doesn't provide one.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe(): void {
      // intentionally empty
    }
    unobserve(): void {
      // intentionally empty
    }
    disconnect(): void {
      // intentionally empty
    }
  } as unknown as typeof ResizeObserver;
}

function branch(
  overrides: Partial<BranchInfo> & Pick<BranchInfo, "id" | "name">
): BranchInfo {
  return { isCurrent: false, ...overrides };
}

const at = { x: 10, y: 10 };

describe("BranchContextMenu", () => {
  it("traps Tab within the menu", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestSwitch={vi.fn()}
        onRequestDelete={vi.fn()}
      />
    );

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: /switch branch/i })
    );
  });

  it("returns focus to the opener when it closes", () => {
    render(
      <button type="button" data-testid="row">
        feature-a
      </button>
    );
    const row = screen.getByTestId("row");
    row.focus();

    const menu = render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestSwitch={vi.fn()}
      />
    );
    screen.getByRole("menuitem", { name: /switch branch/i }).focus();
    menu.unmount();

    expect(document.activeElement).toBe(row);
  });

  it("renders a Switch branch action when onRequestSwitch is provided", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestSwitch={vi.fn()}
      />
    );
    expect(
      screen.getByRole("menuitem", { name: /switch branch/i })
    ).toBeDefined();
  });

  it("invokes onRequestSwitch and closes when Switch branch is chosen", () => {
    const onRequestSwitch = vi.fn();
    const onClose = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={onClose}
        onRequestSwitch={onRequestSwitch}
      />
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /switch branch/i }));
    expect(onRequestSwitch).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables Switch branch for the current branch and does not fire onRequestSwitch", () => {
    const onRequestSwitch = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a", isCurrent: true })}
        position={at}
        onClose={vi.fn()}
        onRequestSwitch={onRequestSwitch}
      />
    );
    const item = screen.getByRole("menuitem", { name: /switch branch/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(item);
    expect(onRequestSwitch).not.toHaveBeenCalled();
  });

  it("renders a generic Merge action when a branch is synced", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestMerge={vi.fn()}
        currentBranchName="main"
      />
    );
    expect(
      screen.getByRole("menuitem", { name: /merge into current branch/i })
    ).toBeDefined();
  });

  it("invokes onRequestMerge and closes when Merge is chosen", () => {
    const onRequestMerge = vi.fn();
    const onClose = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={onClose}
        onRequestMerge={onRequestMerge}
        currentBranchName="main"
      />
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /merge into current branch/i })
    );
    expect(onRequestMerge).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables Merge for the synced branch and does not fire onRequestMerge", () => {
    const onRequestMerge = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a", isCurrent: true })}
        position={at}
        onClose={vi.fn()}
        onRequestMerge={onRequestMerge}
        currentBranchName="feature-a"
      />
    );
    const item = screen.getByRole("menuitem", { name: /merge into/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(item);
    expect(onRequestMerge).not.toHaveBeenCalled();
  });

  it("omits Merge when no branch is synced", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestMerge={vi.fn()}
      />
    );
    expect(screen.queryByRole("menuitem", { name: /merge into/i })).toBeNull();
  });

  it("renders a Delete action for a deletable branch", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={vi.fn()}
        onRequestDelete={vi.fn()}
      />
    );
    expect(screen.getByRole("menuitem", { name: /archive/i })).toBeDefined();
  });

  it("invokes onRequestDelete and closes when Delete is chosen", () => {
    const onRequestDelete = vi.fn();
    const onClose = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={onClose}
        onRequestDelete={onRequestDelete}
      />
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /archive/i }));
    expect(onRequestDelete).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables Delete for the current branch and does not fire onRequestDelete", () => {
    const onRequestDelete = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a", isCurrent: true })}
        position={at}
        onClose={vi.fn()}
        onRequestDelete={onRequestDelete}
      />
    );
    const item = screen.getByRole("menuitem", { name: /archive/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(item);
    expect(onRequestDelete).not.toHaveBeenCalled();
  });

  it.each(["main", "master"])(
    "disables Delete for the default branch %s",
    (name) => {
      const onRequestDelete = vi.fn();
      render(
        <BranchContextMenu
          branch={branch({ id: "b1", name })}
          position={at}
          onClose={vi.fn()}
          onRequestDelete={onRequestDelete}
        />
      );
      const item = screen.getByRole("menuitem", { name: /archive/i });
      expect(item.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(item);
      expect(onRequestDelete).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["the current user", "user-me"],
    ["another user", "user-other"],
  ])(
    "disables Archive with a tooltip for a personal branch owned by %s",
    async (_owner, creator) => {
      const onRequestDelete = vi.fn();
      render(
        <BranchContextMenu
          branch={branch({
            id: "b1",
            name: "personal-1234",
            category: "personal",
            creator,
          })}
          position={at}
          onClose={vi.fn()}
          onRequestDelete={onRequestDelete}
        />
      );
      const item = screen.getByRole("menuitem", { name: /archive/i });
      expect(item.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(item);
      expect(onRequestDelete).not.toHaveBeenCalled();

      // The EDS (Radix) tooltip opens on focus without its hover delay.
      fireEvent.focusIn(item.parentElement as HTMLElement);
      expect((await screen.findByRole("tooltip")).textContent).toBe(
        "Can't archive a personal branch"
      );
    }
  );

  it("keeps Archive enabled for a non-personal, non-current branch", () => {
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a", category: "" })}
        position={at}
        onClose={vi.fn()}
        onRequestDelete={vi.fn()}
      />
    );
    const item = screen.getByRole("menuitem", { name: /archive/i });
    expect(item.getAttribute("aria-disabled")).toBeNull();
  });

  it("leaves Switch and Merge enabled on a non-current personal branch", () => {
    render(
      <BranchContextMenu
        branch={branch({
          id: "b1",
          name: "personal-1234",
          category: "personal",
        })}
        position={at}
        onClose={vi.fn()}
        onRequestSwitch={vi.fn()}
        onRequestMerge={vi.fn()}
        currentBranchName="main"
      />
    );
    expect(
      screen
        .getByRole("menuitem", { name: /switch branch/i })
        .getAttribute("aria-disabled")
    ).toBeNull();
    expect(
      screen
        .getByRole("menuitem", { name: /merge into/i })
        .getAttribute("aria-disabled")
    ).toBeNull();
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={onClose}
        onRequestDelete={vi.fn()}
      />
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on outside pointer-down", () => {
    const onClose = vi.fn();
    render(
      <BranchContextMenu
        branch={branch({ id: "b1", name: "feature-a" })}
        position={at}
        onClose={onClose}
        onRequestDelete={vi.fn()}
      />
    );
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
