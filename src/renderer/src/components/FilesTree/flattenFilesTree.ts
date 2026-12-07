// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { splitOutOfViewNodes } from "@renderer/utils/splitOutOfViewNodes";
import { isExpandableNode } from "@shared/fs";

import type { FsNode } from "@shared/fs";

export type FilesTreeRow =
  | {
      kind: "node";
      key: string;
      node: FsNode;
      level: number;
      isExpandable: boolean;
      isOpen: boolean;
    }
  | { kind: "empty"; key: string; level: number }
  | { kind: "hidden"; key: string; level: number; hiddenCount: number };

// Keyed with a trailing slash for folders, so a folder and a file sharing a
// name prefix ("a" and "a.txt") can't collide.
export const folderOpenStateKey = (node: FsNode) => `/${node.relativePath}/`;

interface FlattenOptions {
  showOutOfView: boolean;
  isOpen: (node: FsNode) => boolean;
}

// An open, fetched folder with nothing to show gets an "empty" or "hidden"
// placeholder row; an open folder not yet fetched gets no rows below it.
export function flattenFilesTree(
  tree: readonly FsNode[],
  { showOutOfView, isOpen }: FlattenOptions
): FilesTreeRow[] {
  const rows: FilesTreeRow[] = [];

  const visit = (visible: readonly FsNode[], level: number) => {
    for (const node of visible) {
      const isExpandable = isExpandableNode(node);
      const open = isExpandable && isOpen(node);
      rows.push({
        kind: "node",
        key: node.fullPath,
        node,
        level,
        isExpandable,
        isOpen: open,
      });
      if (!open || !node.isFetched) continue;

      const children = node.children ?? [];
      const split = splitOutOfViewNodes(children, showOutOfView);
      if (split.visible.length) {
        visit(split.visible, level + 1);
      } else if (children.length) {
        rows.push({
          kind: "hidden",
          key: `${node.fullPath}\0hidden`,
          level,
          hiddenCount: split.hiddenCount,
        });
      } else {
        rows.push({ kind: "empty", key: `${node.fullPath}\0empty`, level });
      }
    }
  };

  visit(splitOutOfViewNodes(tree, showOutOfView).visible, 0);
  return rows;
}
