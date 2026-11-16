// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ClickContextType,
  createStoreWithIpcProvider,
} from "@lore-vcs/branch-visualizer";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { renderGraphMenu } from "../graphMenus";
import {
  nodeBranchDetails,
  TRACKED_NODE,
  type NodeScenario,
} from "./nodeBranchDetails";

import type { GraphMenuAnchor } from "../../lib/useGraphMenuAnchor";
import type {
  BranchLabelClickContext,
  ClickContext,
  EdgeClickContext,
  NodeClickContext,
} from "@lore-vcs/branch-visualizer";

const store = createStoreWithIpcProvider({
  send: vi.fn(),
  on: vi.fn(),
} as unknown as Parameters<typeof createStoreWithIpcProvider>[0]);

const ANCHOR: GraphMenuAnchor = {
  point: { x: 700, y: 500 },
  bounds: { left: 450, top: 300, width: 1000, height: 800 },
};

function nodeContext(scenario: NodeScenario = {}): NodeClickContext {
  return {
    type: ClickContextType.NODE,
    node: {} as NodeClickContext["node"],
    revision: {
      revision: "hash-1",
      revisionNumber: 42,
      metadata: { message: "Fix the bug", timestamp: 1710000000000 },
    } as NodeClickContext["revision"],
    displayInfo: {
      branch: { id: "b1", name: "main", color: "#fff" },
      author: { id: "u1", name: "Alice", initial: "A", avatarColor: "#f00" },
    },
    branchDetails: nodeBranchDetails(scenario),
  };
}

function branchContext(
  type: ClickContextType.BRANCH_LABEL | ClickContextType.EDGE,
  overrides: Partial<BranchLabelClickContext> = {}
): BranchLabelClickContext | EdgeClickContext {
  return {
    type,
    branchId: "b1",
    branchName: "feature-a",
    isRevealedArchived: false,
    isPersonalBranch: false,
    isCurrentBranch: false,
    isTrackedBranch: false,
    ...overrides,
  } as BranchLabelClickContext | EdgeClickContext;
}

function renderMenu(
  context: ClickContext,
  canSyncBranch: (branchId: string) => boolean = () => true
) {
  const deps = {
    readAnchor: () => ANCHOR,
    onClose: vi.fn(),
    canSyncBranch: vi.fn(canSyncBranch),
    onSyncToRevision: vi.fn(),
    onArchiveBranch: vi.fn(),
    onRestoreBranch: vi.fn(),
  };
  const element = renderGraphMenu(context, deps);
  if (element) render(<Provider store={store}>{element}</Provider>);
  return { element, deps };
}

describe("renderGraphMenu", () => {
  it("renders the revision popover for a node", () => {
    const { element } = renderMenu(nodeContext());

    expect(element).not.toBeNull();
    expect(
      screen.getByRole("dialog", { name: /revision context menu/i })
    ).toBeTruthy();
  });

  it("offers Sync to revision for a node on the tracked branch", () => {
    const { deps } = renderMenu(nodeContext(TRACKED_NODE));

    fireEvent.click(
      screen.getByRole("menuitem", { name: /sync to revision/i })
    );

    expect(deps.onSyncToRevision).toHaveBeenCalledWith({
      revision: "hash-1",
      revisionNumber: 42,
      title: "Fix the bug",
      branchId: "b1",
    });
  });

  it("asks the page whether the node's branch can be synced, and offers no Sync when it can't", () => {
    const { deps } = renderMenu(nodeContext(), () => false);

    expect(deps.canSyncBranch).toHaveBeenCalledWith("b1");
    expect(
      screen.getByRole("dialog", { name: /revision context menu/i })
    ).toBeTruthy();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it.each([
    ["a branch label", ClickContextType.BRANCH_LABEL],
    ["an edge", ClickContextType.EDGE],
  ] as const)("renders the branch menu for %s", (_label, type) => {
    const { element } = renderMenu(branchContext(type));

    expect(element).not.toBeNull();
    expect(screen.getByRole("menu", { name: /branch actions/i })).toBeTruthy();
  });

  // Archived lanes are revealable in desktop and neither the label nor the
  // edge trigger is gated against them — the edge's !isArchivedLineage check
  // covers synthesized lineage edges, a disjoint concept. Archive would no-op
  // on an already-deleted branch, so the menu must offer Restore instead.
  it.each([
    ["a branch label", ClickContextType.BRANCH_LABEL],
    ["an edge", ClickContextType.EDGE],
  ] as const)(
    "offers Restore Branch for %s on a revealed archived lane",
    (_l, type) => {
      const { deps } = renderMenu(
        branchContext(type, { isRevealedArchived: true })
      );

      expect(
        screen.queryByRole("menuitem", { name: /archive branch/i })
      ).toBeNull();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /restore branch/i })
      );

      expect(deps.onRestoreBranch).toHaveBeenCalledWith("b1");
      expect(deps.onArchiveBranch).not.toHaveBeenCalled();
    }
  );

  // Parity with the retired plugin, which returned the popover for NODE before
  // it branched on isRevealedArchived. The popover suppresses its own sync
  // action in that state.
  it("still renders the popover for a node on a revealed archived lane", () => {
    const { element } = renderMenu(nodeContext({ isRevealedArchived: true }));

    expect(element).not.toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("renders nothing for an unrecognized context type", () => {
    const { element } = renderMenu({
      type: "something-else",
    } as unknown as ClickContext);

    expect(element).toBeNull();
  });

  it("wraps each menu in the positioning frame at the recorded anchor", () => {
    renderMenu(nodeContext());

    const frame = screen.getByTestId("graph-menu-frame");
    expect(frame.style.position).toBe("fixed");
    expect(frame.contains(screen.getByRole("dialog"))).toBe(true);
  });
});
