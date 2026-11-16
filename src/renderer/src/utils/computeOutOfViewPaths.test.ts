// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { computeOutOfViewPaths } from "./computeOutOfViewPaths";

import type { FsNode } from "@shared/fs";

const dir = (relativePath: string, children?: FsNode[]): FsNode => ({
  name: relativePath.split("/").pop() ?? relativePath,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "directory",
  children,
});

const file = (relativePath: string): FsNode => ({
  name: relativePath.split("/").pop() ?? relativePath,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "file",
});

describe("computeOutOfViewPaths", () => {
  it("returns [] for an empty view file (Everything)", () => {
    const tree = [dir("Content"), dir("Engine")];
    expect(computeOutOfViewPaths("", tree)).toEqual([]);
  });

  it("lists each plain excluded top-level folder, matching the three-folder test-repo scenario", () => {
    const tree = [
      dir("Content"),
      dir("assets"),
      dir("docs"),
      dir("Engine"),
      file("README.md"),
    ];

    expect(computeOutOfViewPaths("/Content\n/assets\n/docs", tree)).toEqual([
      "Content",
      "assets",
      "docs",
    ]);
  });

  // ref 25827: sparse checkout deletes an excluded folder from disk, so
  // it has no tree node at all — must still be reported.
  it("reports a plain exclude even when its folder isn't present in the loaded tree at all", () => {
    const tree = [dir("Engine"), file("README.md")];

    expect(computeOutOfViewPaths("/Content\n/assets\n/docs", tree)).toEqual([
      "Content",
      "assets",
      "docs",
    ]);
  });

  it("does not recurse into an excluded folder's children (boundary only)", () => {
    const tree = [dir("Content", [file("Content/a.txt"), dir("Content/Sub")])];

    expect(computeOutOfViewPaths("/Content", tree)).toEqual(["Content"]);
  });

  it("handles a root exclude (**) with a negated re-include (ref 25827)", () => {
    const tree = [dir("Content"), dir("Engine"), file("README.md")];

    expect(computeOutOfViewPaths("**\n!/Content", tree)).toEqual([
      "Engine",
      "README.md",
    ]);
  });

  it("still walks into a re-included folder to catch a deeper re-exclude", () => {
    const tree = [
      dir("Content", [dir("Content/Secret"), file("Content/a.txt")]),
    ];

    expect(
      computeOutOfViewPaths("**\n!/Content\n/Content/Secret", tree)
    ).toEqual(["Content/Secret"]);
  });

  it("returns [] for an unparseable view file (unsafe path segment) rather than guessing", () => {
    const tree = [dir("Content")];
    expect(computeOutOfViewPaths("/Con*tent", tree)).toEqual([]);
  });

  it("returns [] for a ** rule that isn't first, matching the dialog's own unrepresentable-rules fallback", () => {
    const tree = [dir("Content"), dir("Engine")];
    expect(computeOutOfViewPaths("/Content\n**", tree)).toEqual([]);
  });
});
