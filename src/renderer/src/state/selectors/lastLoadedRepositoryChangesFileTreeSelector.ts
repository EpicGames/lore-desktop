// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { filterMapNodes } from "@renderer/utils/filterMapNodes";

import { lastLoadedRepositoryFileTreeSelector } from "./lastLoadedRepositoryFileTreeSelector";
import { lastLoadedRepositoryStatusFilesSelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { FsNode } from "@shared/fs";

// Derived from statusFiles rather than the built changes tree so it stays
// cheap. Two accepted divergences from the tree-based version: it can be true
// momentarily before the fs tree loads (consumers only gate button
// visibility), and a deleted root-level file — absent from the tree — now
// counts as a modification, which is the more correct answer.
export const hasModifiedFilesSelector = createSelector(
  [lastLoadedRepositoryStatusFilesSelector],
  (statusFiles) => !!statusFiles && statusFiles.length > 0
);

export const lastLoadedRepositoryChangesFileTreeSelector = createSelector(
  [(state: RootState) => lastLoadedRepositoryFileTreeSelector(state, true)],
  (tree) => {
    const filterNode = (node: FsNode): FsNode | null => {
      if (node.type === "directory") {
        // Recursively filter children first
        const filteredChildren = node.children
          ? filterMapNodes(node.children, filterNode)
          : [];

        // Filter out directories with no children, unless the directory itself has a status (e.g. a newly added empty folder)
        if (filteredChildren.length === 0 && !node.status) {
          return null;
        }

        return {
          ...node,
          children: filteredChildren,
        };
      }

      return node;
    };

    return filterMapNodes(tree, filterNode);
  }
);
