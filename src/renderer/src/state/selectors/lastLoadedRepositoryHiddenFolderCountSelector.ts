// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// "N folders hidden by your repository view" bar count (ref 25652). Counts
// boundary directly-excluded paths — the topmost excluded entry per
// branch, not every excluded descendant too, since hiding the parent
// already hides those.
//
// Reads outOfViewPaths directly, not a flagged tree node (ref 25827
// follow-up): a sparse-deleted folder has none to walk to. The tree is
// only consulted to rule out a known file — not a folder, doesn't count
// (see the file card's Add to view action) — everything else counts.

import { createSelector } from "@reduxjs/toolkit";

import { lastLoadedRepositoryFileTreeSelector } from "./lastLoadedRepositoryFileTreeSelector";
import { lastLoadedRepositoryOutOfViewPathsSelector } from "./lastLoadedRepositorySelector";

import type { FsNode } from "@shared/fs";

function findNodeType(
  nodes: readonly FsNode[],
  path: string
): FsNode["type"] | undefined {
  for (const node of nodes) {
    if (node.relativePath === path) return node.type;
    if (node.children) {
      const found = findNodeType(node.children, path);
      if (found) return found;
    }
  }
  return undefined;
}

// A descendant of another excluded path is already covered by hiding that
// ancestor — only the topmost entry per branch should add to the count.
function isBoundaryPath(
  path: string,
  outOfViewPaths: readonly string[]
): boolean {
  return !outOfViewPaths.some(
    (other) => other !== path && path.startsWith(`${other}/`)
  );
}

export const lastLoadedRepositoryHiddenFolderCountSelector = createSelector(
  [
    lastLoadedRepositoryOutOfViewPathsSelector,
    lastLoadedRepositoryFileTreeSelector,
  ],
  (outOfViewPaths, tree) => {
    let count = 0;
    for (const path of outOfViewPaths) {
      if (!isBoundaryPath(path, outOfViewPaths)) continue;
      if (findNodeType(tree, path) === "file") continue;
      count += 1;
    }
    return count;
  }
);
