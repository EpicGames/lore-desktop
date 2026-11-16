// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { FsNode } from "@shared/fs";

/**
 * Efficiently filters and maps over an array of nodes using a single reduce pass.
 * More performant than .map().filter() as it avoids null allocations and intermediate arrays.
 *
 * @param nodes - Array of file system nodes to process
 * @param transform - Function that transforms a node or returns null to skip it
 * @returns New array with transformed nodes, excluding nulls
 */
export const filterMapNodes = (
  nodes: FsNode[],
  transform: (node: FsNode) => FsNode | null
): FsNode[] => {
  // Using reduce for performance - single pass, no intermediate arrays
  return nodes.reduce<FsNode[]>((acc, node) => {
    const transformed = transform(node);
    if (transformed !== null) {
      acc.push(transformed);
    }
    return acc;
  }, []);
};
