// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryHiddenFolderCountSelector } from "../lastLoadedRepositoryHiddenFolderCountSelector";

import type { FsNode } from "@shared/fs";

// resultFunc is the pure combiner createSelector wraps — exercised directly
// so the fixture is (outOfViewPaths, tree), not a full RootState.
const countHiddenFolders =
  lastLoadedRepositoryHiddenFolderCountSelector.resultFunc as (
    outOfViewPaths: readonly string[],
    tree: readonly FsNode[]
  ) => number;

const dir = (relativePath: string, children?: FsNode[]): FsNode => ({
  name: relativePath.split("/").pop()!,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "directory",
  children,
});

const file = (relativePath: string): FsNode => ({
  name: relativePath.split("/").pop()!,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "file",
});

describe("lastLoadedRepositoryHiddenFolderCountSelector", () => {
  it("returns 0 when nothing is excluded", () => {
    expect(countHiddenFolders([], [dir("src"), file("README.md")])).toBe(0);
  });

  it("counts an excluded folder that's still present in the tree", () => {
    expect(countHiddenFolders(["Plugins"], [dir("Plugins")])).toBe(1);
  });

  it("does not count a lone excluded file — only the card, no folder", () => {
    expect(countHiddenFolders(["secrets.txt"], [file("secrets.txt")])).toBe(0);
  });

  // ref 25827: a sparse-deleted folder has no tree node — defaults to
  // counted rather than disappearing from the total.
  it("counts an excluded folder that's been fully sparse-deleted (absent from the tree)", () => {
    expect(countHiddenFolders(["Content"], [dir("Engine")])).toBe(1);
  });

  it("does not double-count a nested path under an already-excluded ancestor", () => {
    expect(
      countHiddenFolders(["Plugins", "Plugins/GameFeatures"], [dir("Plugins")])
    ).toBe(1);
  });

  it("counts multiple independent excluded paths", () => {
    expect(
      countHiddenFolders(
        ["Plugins", "Content"],
        [dir("Plugins"), dir("Source")]
      )
    ).toBe(2);
  });

  it("counts a sparse-deleted path alongside a still-present excluded folder", () => {
    expect(countHiddenFolders(["Plugins", "Content"], [dir("Source")])).toBe(2);
  });
});
