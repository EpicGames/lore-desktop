// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { filterMapNodes } from "@renderer/utils/filterMapNodes";

import { lastLoadedRepositoryFileTreeSelector } from "./lastLoadedRepositoryFileTreeSelector";
import { selectLastLoadedRepositoryStatusFileIndexes } from "./lastLoadedRepositoryStatusFileIndexesSelector";

import type { RootState } from "../store";
import type { FsNode } from "@shared/fs";

export const lastLoadedRepositoryConflictsFileTreeSelector = createSelector(
  [
    (state: RootState) => lastLoadedRepositoryFileTreeSelector(state, true),
    selectLastLoadedRepositoryStatusFileIndexes,
  ],
  (tree, lookups) => {
    if (!lookups) return tree;

    const filterAndEnhanceNode = (node: FsNode): FsNode | null => {
      if (node.type === "directory") {
        // Recursively filter children first
        const filteredChildren = node.children
          ? filterMapNodes(node.children, filterAndEnhanceNode)
          : [];

        if (filteredChildren.length === 0) {
          return null;
        }

        return {
          ...node,
          children: filteredChildren,
        };
      }

      if (!node.status?.flagConflict) {
        return null;
      }

      const isResolved = lookups.resolvedConflictPathsSet.has(
        node.relativePath
      );

      if (isResolved) {
        return {
          ...node,
          status: {
            ...node.status,
            flagConflictUnresolved: false,
          },
          isStaged: true,
        };
      }

      return node;
    };

    return filterMapNodes(tree, filterAndEnhanceNode);
  }
);
