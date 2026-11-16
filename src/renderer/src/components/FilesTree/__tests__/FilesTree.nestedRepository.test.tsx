// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A nested repository (its own .lore/.urc) renders as a non-expandable row
// with a "Separate repository" badge, and carries the nested marker through
// to the context menu's data attribute instead of the usual node-type one.
//
// @vitest-environment jsdom

import {
  contextMenuIsNestedRepositoryAttributeName,
  contextMenuNodeTypeAttributeName,
} from "@renderer/components/connected/FilesTreeContextMenuConnected";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { FsNode } from "@shared/fs";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

// Passthrough: the row's own rendering is what's under test here, not the slot.
vi.mock("../../plugins/OverridableSlot", () => ({
  OverridableSlot: ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  ),
}));

const { FilesTree } = await import("../FilesTree");

// jsdom lacks CSS.escape, which react-aria (EDS Tooltip) calls on mount.
beforeAll(() => {
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
});

const NESTED_NODE: FsNode = {
  name: "vendor-repo",
  relativePath: "vendor-repo",
  fullPath: "/repo/vendor-repo",
  type: "directory",
  isNestedRepository: true,
};

const PLAIN_DIR_NODE: FsNode = {
  name: "src",
  relativePath: "src",
  fullPath: "/repo/src",
  type: "directory",
  children: [],
};

const onFileClick = vi.fn();

const renderTree = (tree: FsNode[]) =>
  render(
    <I18nextProvider i18n={i18n}>
      <FilesTree tree={tree} onFileClick={onFileClick} />
    </I18nextProvider>
  );

describe("FilesTree — nested repository", () => {
  it("shows the Separate repository badge", () => {
    renderTree([NESTED_NODE]);

    expect(
      screen.getByText(i18n.t("filesTree.nestedRepository.badge"))
    ).toBeTruthy();
  });

  it("resolves a real, non-key tooltip string for the badge", () => {
    // Guards against a missing translation key, same convention as the
    // other row badges (e.g. the symlink tooltip).
    const tooltip = i18n.t("filesTree.nestedRepository.tooltip");
    expect(tooltip).toBeTruthy();
    expect(tooltip).not.toBe("filesTree.nestedRepository.tooltip");
  });

  it("does not offer an expand chevron or an empty-folder row on click", () => {
    renderTree([NESTED_NODE]);

    expect(screen.queryByText(i18n.t("filesTree.folder.empty"))).toBeNull();

    fireEvent.click(screen.getByText(NESTED_NODE.name));

    // Expanding a real folder would reveal "No Files" for an empty one;
    // a nested repository must stay collapsed instead, since it has no
    // children to reveal at all.
    expect(screen.queryByText(i18n.t("filesTree.folder.empty"))).toBeNull();
  });

  it("marks the row's context-menu attribute as nested, not by node type alone", () => {
    const { container } = renderTree([NESTED_NODE]);
    const row = container.querySelector(
      `[${contextMenuIsNestedRepositoryAttributeName}]`
    );

    expect(row?.getAttribute(contextMenuIsNestedRepositoryAttributeName)).toBe(
      "true"
    );
    expect(row?.getAttribute(contextMenuNodeTypeAttributeName)).toBe(
      "directory"
    );
  });

  it("marks an ordinary directory's attribute as not-nested", () => {
    const { container } = renderTree([PLAIN_DIR_NODE]);
    const row = container.querySelector(
      `[${contextMenuIsNestedRepositoryAttributeName}]`
    );

    expect(row?.getAttribute(contextMenuIsNestedRepositoryAttributeName)).toBe(
      "false"
    );
  });
});
