// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ClickContextType,
  createStoreWithIpcProvider,
  selectLocale,
} from "@lore-vcs/branch-visualizer";
import { fireEvent, render as rtlRender, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { RevisionContextMenu } from "../RevisionContextMenu";
import {
  nodeBranchDetails,
  TRACKED_NODE,
  type NodeScenario,
} from "./nodeBranchDetails";

import type { NodeClickContext } from "@lore-vcs/branch-visualizer";
import type { ReactElement } from "react";

// The popover reads the locale from the visualizer store (it renders inside
// the visualizer's Provider in the real tree, via the ContextMenu portal), so
// every render here needs a store. The provider is a no-op: nothing in these
// cases issues a command.
const store = createStoreWithIpcProvider({
  send: vi.fn(),
  on: vi.fn(),
} as unknown as Parameters<typeof createStoreWithIpcProvider>[0]);

function render(ui: ReactElement) {
  return rtlRender(<Provider store={store}>{ui}</Provider>);
}

function makeContext(
  overrides: {
    revision?: Partial<NodeClickContext["revision"]>;
    metadata?: { message?: string; timestamp?: number };
    author?: Partial<NodeClickContext["displayInfo"]["author"]>;
    branch?: Partial<NodeClickContext["displayInfo"]["branch"]>;
    scenario?: NodeScenario;
  } = {}
): NodeClickContext {
  return {
    type: ClickContextType.NODE,
    node: {} as NodeClickContext["node"],
    revision: {
      revision: "hash-1",
      revisionNumber: 42,
      metadata: overrides.metadata ?? {
        message: "Fix the bug",
        timestamp: 1710000000000,
      },
      ...overrides.revision,
    } as NodeClickContext["revision"],
    displayInfo: {
      branch: { id: "b1", name: "main", color: "#fff", ...overrides.branch },
      author: {
        id: "u1",
        name: "Alice",
        initial: "A",
        avatarColor: "#ff0000",
        ...overrides.author,
      },
    },
    branchDetails: nodeBranchDetails(overrides.scenario),
  };
}

describe("RevisionContextMenu", () => {
  it("renders author, branch/revision line, and commit message", () => {
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Fix the bug")).toBeTruthy();
    // The branch on its own line, carrying its full name for a truncated
    // display; the revision number and time on the next.
    expect(screen.getByText("main").getAttribute("title")).toBe("main");
    expect(screen.getByText(/^Revision #42 · /)).toBeTruthy();
  });

  it("falls back to a no-message placeholder when the revision has none", () => {
    render(
      <RevisionContextMenu
        context={makeContext({ metadata: { message: "", timestamp: 0 } })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.getByText(/No message/i)).toBeTruthy();
  });

  it("shows Sync to revision on the current branch at an unsynced revision and fires the callback", () => {
    const onSyncToRevision = vi.fn();
    const onClose = vi.fn();
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={onClose}
        canSyncBranch
        onSyncToRevision={onSyncToRevision}
      />
    );

    const item = screen.getByRole("menuitem", { name: /sync to revision/i });
    fireEvent.click(item);

    expect(onSyncToRevision).toHaveBeenCalledWith({
      revision: "hash-1",
      revisionNumber: 42,
      title: "Fix the bug",
      branchId: "b1",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The host's dialog shows this title; it derives the same first line itself
  // (deriveRevisionTitle) when it resolves a revision on its own.
  it("passes only the message's first line as the title", () => {
    const onSyncToRevision = vi.fn();
    render(
      <RevisionContextMenu
        context={makeContext({
          metadata: { message: "Subject line\r\n\r\nBody text", timestamp: 1 },
        })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={onSyncToRevision}
      />
    );

    fireEvent.click(
      screen.getByRole("menuitem", { name: /sync to revision/i })
    );

    expect(onSyncToRevision).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Subject line" })
    );
  });

  it("shows Sync to revision on the tracked (non-current) branch, e.g. a personal branch's synced ancestor", () => {
    const onSyncToRevision = vi.fn();
    render(
      <RevisionContextMenu
        context={makeContext({ scenario: TRACKED_NODE })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={onSyncToRevision}
      />
    );

    fireEvent.click(
      screen.getByRole("menuitem", { name: /sync to revision/i })
    );

    expect(onSyncToRevision).toHaveBeenCalledWith(
      expect.objectContaining({ revision: "hash-1" })
    );
  });

  it.each([
    ["the current branch", {}],
    ["the tracked branch", TRACKED_NODE],
  ] as const)(
    "hides the action on a revealed archived revision of %s",
    (_label, scenario) => {
      render(
        <RevisionContextMenu
          context={makeContext({
            scenario: { ...scenario, isRevealedArchived: true },
          })}
          onClose={vi.fn()}
          canSyncBranch
          onSyncToRevision={vi.fn()}
        />
      );
      expect(screen.queryByRole("menuitem")).toBeNull();
    }
  );

  // The host can only switch to a branch in its branch list; for any other it
  // would refuse, so the action is not offered.
  it("hides the action when the node's branch is not in the host's branch list", () => {
    render(
      <RevisionContextMenu
        context={makeContext({
          scenario: { ...TRACKED_NODE, nodeBranchId: "feature" },
          branch: { id: "feature", name: "feature" },
        })}
        onClose={vi.fn()}
        canSyncBranch={false}
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  // Matches the host's Revisions page: syncing to another branch's revision
  // switches to that branch first, so the node's own branch id goes along.
  it("shows the action on a branch that is neither current nor tracked, passing that branch", () => {
    const onSyncToRevision = vi.fn();
    render(
      <RevisionContextMenu
        context={makeContext({
          scenario: { ...TRACKED_NODE, nodeBranchId: "feature" },
          branch: { id: "feature", name: "feature" },
        })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={onSyncToRevision}
      />
    );

    fireEvent.click(
      screen.getByRole("menuitem", { name: /sync to revision/i })
    );

    expect(onSyncToRevision).toHaveBeenCalledWith(
      expect.objectContaining({ revision: "hash-1", branchId: "feature" })
    );
  });

  it("hides the action on a revealed archived revision of another branch", () => {
    render(
      <RevisionContextMenu
        context={makeContext({
          scenario: {
            ...TRACKED_NODE,
            nodeBranchId: "feature",
            isRevealedArchived: true,
          },
        })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("hides the action on the synced revision even when it sits on another branch", () => {
    render(
      <RevisionContextMenu
        context={makeContext({
          scenario: {
            ...TRACKED_NODE,
            nodeBranchId: "feature",
            currentRevisionId: "hash-1",
          },
        })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("labels the action Load Backup on a personal branch", () => {
    render(
      <RevisionContextMenu
        context={makeContext({ scenario: { branchCategory: "personal" } })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.getByRole("menuitem", { name: /Load Backup/i })).toBeTruthy();
    expect(screen.getByText(/^Backup #42 · /)).toBeTruthy();
  });

  it("keeps the Load Backup label on a personal branch that is not checked out", () => {
    render(
      <RevisionContextMenu
        context={makeContext({
          scenario: {
            branchCategory: "personal",
            nodeBranchId: "personal-me",
          },
        })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.getByRole("menuitem", { name: /Load Backup/i })).toBeTruthy();
  });

  it("hides the action when the revision is already the synced revision", () => {
    render(
      <RevisionContextMenu
        context={makeContext({ scenario: { currentRevisionId: "hash-1" } })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={onClose}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Regression guard: the port set fontSize inline on the username, which
  // outranks the class behind Text's uiMDBold variant and silently pinned it
  // back to the 12px this feature is undoing.
  it("leaves the username's size to the uiMDBold variant", () => {
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    const username = screen.getByText("Alice");
    expect(username.style.fontSize).toBe("");
    expect(username.style.fontWeight).toBe("");
  });

  // The action row is the shared ContextMenuItem, not a bespoke button — the
  // hover affordance the port had dropped comes with it.
  it("renders its action through the shared menu item", () => {
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    const item = screen.getByRole("menuitem", { name: /sync to revision/i });
    expect(item.style.height).toBe("22px");

    fireEvent.mouseEnter(item);
    expect(item.style.backgroundColor).toBe("rgb(0, 112, 224)");
  });

  // Expectation is computed with the same options rather than hardcoded:
  // vitest pins no TZ and the formatter passes no timeZone, so a literal
  // string would pass locally and fail on a UTC CI box.
  it("formats the timestamp with the reference's field set", () => {
    const timestamp = Date.UTC(2026, 7, 5, 16, 8, 12);
    const locale = selectLocale(store.getState());
    const expected = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    }).format(new Date(timestamp));

    render(
      <RevisionContextMenu
        context={makeContext({ metadata: { message: "m", timestamp } })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    expect(screen.getByText(new RegExp(escapeRegExp(expected)))).toBeTruthy();
    // Seconds are the tell that toLocaleString() is back.
    expect(expected).not.toMatch(/:\d\d:\d\d/);
  });

  it("renders Unknown time when the revision carries no timestamp", () => {
    render(
      <RevisionContextMenu
        context={makeContext({ metadata: { message: "m", timestamp: 0 } })}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    expect(screen.getByText(/unknown time/i)).toBeTruthy();
  });

  it("traps Tab within the popover", () => {
    render(
      <RevisionContextMenu
        context={makeContext()}
        onClose={vi.fn()}
        canSyncBranch
        onSyncToRevision={vi.fn()}
      />
    );

    fireEvent.keyDown(document, { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByRole("menuitem"));
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
