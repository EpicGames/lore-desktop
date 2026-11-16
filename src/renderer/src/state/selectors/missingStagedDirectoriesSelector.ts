// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreNodeType } from "@lore-vcs/sdk/types/enums";
import { createSelector } from "@reduxjs/toolkit";

import {
  lastLoadedRepositoryRevisionLocalSelector,
  lastLoadedRepositoryStatusFilesSelector,
} from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { LoreRepositoryStatusFileEventData } from "@lore-vcs/sdk/types/events";
import type { FsNode } from "@shared/fs";

// Dedupe is global, not per-file: files sharing a common root would otherwise
// re-list that root once per file.
export function collectDirectories(
  statusFiles: LoreRepositoryStatusFileEventData[]
): string[] {
  if (statusFiles.length === 0) return [];

  // Root always: every other listing grafts onto it, and the bucket may be
  // empty (retry drops it, resetFilesTree clears it), in which case descendant
  // listings are silently dropped by the reducer.
  const dirs = new Set<string>(["/"]);

  for (const file of statusFiles) {
    const chunks = file.path.split("/").filter(Boolean);

    // A file contributes its parent directories, not itself.
    if (file.type === LoreNodeType.FILE) {
      chunks.pop();
    }

    let acc = "";
    for (const chunk of chunks) {
      acc = acc ? `${acc}/${chunk}` : chunk;
      dirs.add(`/${acc}`);
    }
  }

  return [...dirs];
}

function collectFetchedDirectories(
  nodes: FsNode[],
  fetched: Record<string, true>
): void {
  for (const node of nodes) {
    if (!node.isFetched) continue;
    fetched[`/${node.relativePath}`] = true;
    if (node.children) collectFetchedDirectories(node.children, fetched);
  }
}

// Changed-file directories not yet listed into the current revision's bucket.
// A matching revision says nothing about this: folders created between visits
// and buckets refilled by the File Browser both leave gaps under the same key.
// Directories that can never graft (deleted from disk, failed reads) stay in
// the result, so callers must treat a stable result as settled.
export const selectMissingStagedDirectories = createSelector(
  [
    lastLoadedRepositoryStatusFilesSelector,
    (state: RootState) =>
      state.filesTree.list[
        lastLoadedRepositoryRevisionLocalSelector(state) ?? ""
      ],
  ],
  (statusFiles, bucket): string[] => {
    const dirs = collectDirectories(statusFiles ?? []);
    if (dirs.length === 0) return dirs;

    // Null-prototype: keys are user-controlled folder names.
    const fetched: Record<string, true> = Object.create(null);
    // A bucket exists only once "/" has been listed or seeded. A seeded empty
    // root stays current because the watcher re-lists "/" for any change
    // directly under it.
    if (bucket) {
      fetched["/"] = true;
      collectFetchedDirectories(bucket, fetched);
    }
    return dirs.filter((dir) => !fetched[dir]);
  }
);
