// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// One level of the "show folders outside the view" toggle (ref 25652):
// out-of-view nodes hide entirely by default instead of just dimming.
// Shallow by design — callers apply this per level (FilesTree's root
// list, then each expanded folder).
//
// Hides on isDirectlyOutOfView, not isOutOfView — see FsNode's doc comment
// (shared/fs.ts) for why a mixed directory must stay visible.

import type { FsNode } from "@shared/fs";

export interface SplitOutOfViewNodes {
  visible: FsNode[];
  hiddenCount: number;
}

export function splitOutOfViewNodes(
  nodes: readonly FsNode[],
  showOutOfView: boolean
): SplitOutOfViewNodes {
  if (showOutOfView) return { visible: [...nodes], hiddenCount: 0 };

  const visible: FsNode[] = [];
  let hiddenCount = 0;
  for (const node of nodes) {
    if (node.isDirectlyOutOfView) {
      hiddenCount += 1;
    } else {
      visible.push(node);
    }
  }
  return { visible, hiddenCount };
}
