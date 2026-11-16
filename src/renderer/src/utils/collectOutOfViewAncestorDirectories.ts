// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The hidden-folder count tells a file from a folder by looking it up in
// the lazily-loaded file tree — a path under an unexpanded folder has no
// node to look up, so a file exclusion is miscounted as a folder until its
// parent loads. Lists the ancestor directories that need loading to fix
// that; mirrors collectDirectories's own parent-chain logic
// (missingStagedDirectoriesSelector).

export function collectOutOfViewAncestorDirectories(
  outOfViewPaths: readonly string[]
): string[] {
  if (outOfViewPaths.length === 0) return [];

  // Root always: every other listing grafts onto it (filesTreeSlice's
  // applyDirectoryListing drops a listing whose parent hasn't landed yet).
  const dirs = new Set<string>(["/"]);

  for (const path of outOfViewPaths) {
    const chunks = path.split("/").filter(Boolean);
    chunks.pop(); // the path itself, file or folder, isn't an ancestor of itself

    let acc = "";
    for (const chunk of chunks) {
      acc = acc ? `${acc}/${chunk}` : chunk;
      dirs.add(`/${acc}`);
    }
  }

  return [...dirs];
}
