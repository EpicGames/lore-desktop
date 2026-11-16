// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18nInstance from "../../i18n";
import { GraphBranchContextMenu } from "../GraphBranchContextMenu";

function renderMenu(
  overrides: Partial<{
    isPersonalBranch: boolean;
    isCurrentBranch: boolean;
    isTrackedBranch: boolean;
    isRevealedArchived: boolean;
    onArchive: (branchId: string) => void;
    onClose: () => void;
  }> = {}
) {
  const onArchive = overrides.onArchive ?? vi.fn();
  const onRestore = vi.fn();
  const onClose = overrides.onClose ?? vi.fn();
  render(
    <GraphBranchContextMenu
      branchId="b1"
      isPersonalBranch={overrides.isPersonalBranch ?? false}
      isCurrentBranch={overrides.isCurrentBranch ?? false}
      isTrackedBranch={overrides.isTrackedBranch ?? false}
      isRevealedArchived={overrides.isRevealedArchived ?? false}
      onArchive={onArchive}
      onRestore={onRestore}
      onClose={onClose}
    />
  );
  return { onArchive, onRestore, onClose };
}

describe("GraphBranchContextMenu", () => {
  it("renders the Branch actions header and the archive item", () => {
    renderMenu();

    expect(screen.getByText("Branch actions")).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: /archive branch/i })
    ).toBeTruthy();
  });

  it("archives by branch id and closes", () => {
    const { onArchive, onClose } = renderMenu();

    fireEvent.click(screen.getByRole("menuitem", { name: /archive branch/i }));

    expect(onArchive).toHaveBeenCalledWith("b1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("disables archiving a personal branch", () => {
    const { onArchive } = renderMenu({ isPersonalBranch: true });

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(item);
    expect(onArchive).not.toHaveBeenCalled();
  });

  it.each([
    ["the current branch", { isCurrentBranch: true }],
    ["a tracked branch", { isTrackedBranch: true }],
  ])("disables archiving %s", (_label, overrides) => {
    const { onArchive } = renderMenu(overrides);

    const item = screen.getByRole("menuitem", { name: /archive branch/i });
    expect(item.getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(item);
    expect(onArchive).not.toHaveBeenCalled();
  });

  it("offers restore instead of archive on a revealed archived lane", () => {
    const { onRestore, onClose } = renderMenu({ isRevealedArchived: true });

    expect(screen.queryByRole("menuitem", { name: /archive branch/i })).toBe(
      null
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /restore branch/i }));

    expect(onRestore).toHaveBeenCalledWith("b1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Archive's personal/synced gates don't apply: restoring is how a revealed
  // personal lane comes back.
  it("keeps restore enabled for a personal branch", () => {
    const { onRestore } = renderMenu({
      isRevealedArchived: true,
      isPersonalBranch: true,
    });

    const item = screen.getByRole("menuitem", { name: /restore branch/i });
    expect(item.getAttribute("aria-disabled")).not.toBe("true");

    fireEvent.click(item);
    expect(onRestore).toHaveBeenCalledWith("b1");
  });

  // The visualizer's ContextMenu closes only on an outside mousedown, so
  // without this the branch menu would have no keyboard dismissal at all.
  it("closes on Escape", () => {
    const { onClose } = renderMenu();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("localization", () => {
    afterEach(async () => {
      await act(async () => {
        await i18nInstance.changeLanguage("en");
      });
    });

    it("re-renders the archive label in the active language", async () => {
      i18nInstance.addResourceBundle("xx", "translation", {
        "graphBranchMenu.archive": "Archivieren",
      });
      renderMenu();

      await act(async () => {
        await i18nInstance.changeLanguage("xx");
      });

      expect(
        screen.getByRole("menuitem", { name: /archivieren/i })
      ).toBeTruthy();
    });
  });
});
