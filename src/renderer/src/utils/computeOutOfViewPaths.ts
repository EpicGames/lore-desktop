// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Recovers outOfViewPaths from .lore/view directly (ref 25827):
// FILTER_EXCLUDE only fires off a sync with real deltas, so a status read
// right after a restart reports nothing even with a genuinely active view.
// Uses the same tri-state matcher the switch dialog's checkboxes use, so
// negation and ** resolve identically.
//
// A plain `/path` exclude is read straight off the rules — real whether or
// not its folder is still materialized, since sparse checkout can delete it
// entirely, leaving no tree node to flag. Only a root `**` exclude needs
// the tree, since "everything else" can only be enumerated against it.

import { parseViewFilterPathspec } from "./viewFilterPathspec";
import { isPathIncluded } from "./viewFilterSelection";

import type { ViewFilterSelections } from "./viewFilterSelection";
import type { FsNode } from "@shared/fs";

function collectExcludedFromTree(
  nodes: readonly FsNode[],
  selections: ViewFilterSelections,
  result: string[]
): void {
  for (const node of nodes) {
    if (!isPathIncluded(selections, node.relativePath)) {
      // Boundary only: this node's exclusion already covers every
      // descendant, same shape as a real FILTER_EXCLUDE event, so don't
      // recurse into it.
      result.push(node.relativePath);
      continue;
    }
    // Included here, but a deeper rule can still re-exclude a subtree
    // (e.g. ** + !/Content + /Content/Secret) — keep walking.
    if (node.children) {
      collectExcludedFromTree(node.children, selections, result);
    }
  }
}

// Returns [] when the view file is empty or unparseable (an unsafe path
// segment, a non-leading **, etc.) — matches "no view", not a guess.
export function computeOutOfViewPaths(
  viewFileContent: string,
  tree: readonly FsNode[]
): string[] {
  const { selections } = parseViewFilterPathspec(viewFileContent);
  if (!selections) return [];

  const result: string[] = [];

  // Every plain-false key but the root is a real excluded path; setCheckState
  // already drops any key a later rule made redundant.
  for (const path in selections) {
    if (path !== "" && selections[path] === false) {
      result.push(path);
    }
  }

  // A root exclude (**) has no path of its own — only the tree can say
  // what else exists that isn't named by a re-inclusion rule.
  if (selections[""] === false) {
    collectExcludedFromTree(tree, selections, result);
  }

  // The tree walk can rediscover a path the rule loop already added (a
  // deeper re-exclude under a re-included ** subtree) — dedupe.
  return [...new Set(result)];
}
