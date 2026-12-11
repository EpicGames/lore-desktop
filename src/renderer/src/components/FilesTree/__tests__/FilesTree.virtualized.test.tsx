// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Every file is undownloaded until Lore reports what the store holds, so a
// virtual clone marks every file row with a cloud badge — except a row with
// a local status, which is on disk by definition.
//
// @vitest-environment jsdom

import { LoreFileAction } from "@lore-vcs/sdk/types/enums";
import i18n from "@renderer/utils/i18n";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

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

const fileNode: FsNode = {
  name: "level.umap",
  relativePath: "level.umap",
  fullPath: "/repo/level.umap",
  type: "file",
};

const dirNode: FsNode = {
  name: "Content",
  relativePath: "Content",
  fullPath: "/repo/Content",
  type: "directory",
  children: [],
};

const renderTree = (
  tree: FsNode[],
  props: Partial<Parameters<typeof FilesTree>[0]> = {}
) =>
  render(
    <I18nextProvider i18n={i18n}>
      <FilesTree tree={tree} onFileClick={vi.fn()} {...props} />
    </I18nextProvider>
  );

describe("FilesTree — virtualized-repository cloud badge", () => {
  it("marks a file row as undownloaded on a virtual clone", () => {
    renderTree([fileNode], { isVirtualizedRepository: true });
    expect(screen.getByTestId("undownloaded-badge")).toBeTruthy();
  });

  it("omits the badge on an ordinary repository", () => {
    renderTree([fileNode], { isVirtualizedRepository: false });
    expect(screen.queryByTestId("undownloaded-badge")).toBeNull();
  });

  it("never marks a folder row, even on a virtual clone", () => {
    renderTree([dirNode], { isVirtualizedRepository: true });
    expect(screen.queryByTestId("undownloaded-badge")).toBeNull();
  });

  it("omits the badge on a row with a local status, even on a virtual clone", () => {
    renderTree(
      [
        {
          ...fileNode,
          status: { action: LoreFileAction.ADD } as FsNode["status"],
        },
      ],
      { isVirtualizedRepository: true }
    );
    expect(screen.queryByTestId("undownloaded-badge")).toBeNull();
  });
});
