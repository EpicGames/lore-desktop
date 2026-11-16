// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { splitOutOfViewNodes } from "./splitOutOfViewNodes";

import type { FsNode } from "@shared/fs";

const node = (relativePath: string, isDirectlyOutOfView = false): FsNode => ({
  name: relativePath,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "file",
  isOutOfView: isDirectlyOutOfView,
  isDirectlyOutOfView,
});

describe("splitOutOfViewNodes", () => {
  it("returns every node unfiltered and a zero count when showOutOfView is true", () => {
    const nodes = [node("a", true), node("b")];
    expect(splitOutOfViewNodes(nodes, true)).toEqual({
      visible: nodes,
      hiddenCount: 0,
    });
  });

  it("drops directly-out-of-view nodes and counts them when showOutOfView is false", () => {
    const visibleNode = node("b");
    const result = splitOutOfViewNodes([node("a", true), visibleNode], false);

    expect(result.visible).toEqual([visibleNode]);
    expect(result.hiddenCount).toBe(1);
  });

  it("returns an empty visible list with hiddenCount 0 for an empty input", () => {
    expect(splitOutOfViewNodes([], false)).toEqual({
      visible: [],
      hiddenCount: 0,
    });
  });

  it("keeps every node visible when none are directly out of view", () => {
    const nodes = [node("a"), node("b")];
    expect(splitOutOfViewNodes(nodes, false)).toEqual({
      visible: nodes,
      hiddenCount: 0,
    });
  });

  // A mixed directory must stay visible — see FsNode's doc comment
  // (shared/fs.ts) for why.
  it("keeps a mixed directory visible: isOutOfView true but isDirectlyOutOfView false", () => {
    const mixed: FsNode = {
      name: "Content",
      relativePath: "Content",
      fullPath: "/repo/Content",
      type: "directory",
      isOutOfView: true,
      isDirectlyOutOfView: false,
    };

    const result = splitOutOfViewNodes([mixed], false);

    expect(result.visible).toEqual([mixed]);
    expect(result.hiddenCount).toBe(0);
  });
});
