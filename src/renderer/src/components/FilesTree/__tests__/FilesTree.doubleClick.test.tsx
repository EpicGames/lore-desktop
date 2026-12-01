// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FsNode } from "@shared/fs";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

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

const FILE_NODE: FsNode = {
  name: "a.txt",
  relativePath: "src/a.txt",
  fullPath: "/repo/src/a.txt",
  type: "file",
};

const SRC_NODE: FsNode = {
  name: "src",
  relativePath: "src",
  fullPath: "/repo/src",
  type: "directory",
  isFetched: true,
  children: [FILE_NODE],
};

const NESTED_NODE: FsNode = {
  name: "vendor-repo",
  relativePath: "vendor-repo",
  fullPath: "/repo/vendor-repo",
  type: "directory",
  isNestedRepository: true,
};

const onFileClick = vi.fn();
const onFileDoubleClick = vi.fn();

const renderTree = (tree: FsNode[]) =>
  render(
    <I18nextProvider i18n={i18n}>
      <FilesTree
        tree={tree}
        expandedByDefault
        onFileClick={onFileClick}
        onFileDoubleClick={onFileDoubleClick}
      />
    </I18nextProvider>
  );

beforeEach(() => {
  onFileClick.mockReset();
  onFileDoubleClick.mockReset();
});

describe("FilesTree — double-click", () => {
  it("reports a double-clicked file", () => {
    renderTree([SRC_NODE]);

    fireEvent.doubleClick(screen.getByText("a.txt"));

    expect(onFileDoubleClick).toHaveBeenCalledExactlyOnceWith(FILE_NODE);
  });

  it("ignores a double-clicked folder or nested repository", () => {
    renderTree([SRC_NODE, NESTED_NODE]);

    fireEvent.doubleClick(screen.getByText("src"));
    fireEvent.doubleClick(screen.getByText("vendor-repo"));

    expect(onFileDoubleClick).not.toHaveBeenCalled();
  });
});
