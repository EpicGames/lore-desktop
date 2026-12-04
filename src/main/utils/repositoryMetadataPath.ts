// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lstat, readlink } from "fs/promises";
import path from "path";

import { REPOSITORY_METADATA_FOLDER_NAMES } from "@shared/fs";

import {
  reconcileRealPaths,
  realpathOfNearestAncestor,
  realpathRootCached,
  realpathWithVfsFallback,
  resolveInsideDirectory,
} from "./resolveInsideDirectory";

// Version-control metadata: Lore folders plus .git. Compared case-insensitively
// (macOS and Windows volumes usually are).
const METADATA_DIRS = new Set([...REPOSITORY_METADATA_FOLDER_NAMES, ".git"]);

export const isMetadataDirName = (name: string): boolean =>
  METADATA_DIRS.has(name.toLowerCase());

// True when target (absolute, inside root) has a metadata directory as any segment below root.
export const hasMetadataSegment = (root: string, target: string): boolean =>
  path
    .relative(path.resolve(root), path.resolve(target))
    .split(path.sep)
    .some(isMetadataDirName);

// Matches the kernel's symlink-follow limit (Linux MAXSYMLINKS).
const MAX_SYMLINK_HOPS = 40;

// A missing leaf (a save of a new file) can still sit under an in-repo symlink
// to .lore, so fall back to the nearest existing ancestor's real path. A
// dangling leaf link is followed by the write, so resolve where it points.
const realpathAllowingMissingLeaf = async (
  target: string,
  hops = 0
): Promise<string> => {
  try {
    return await realpathWithVfsFallback(target);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") {
      throw err;
    }
    const leaf = await lstat(target).catch(() => null);
    if (!leaf?.isSymbolicLink()) {
      return realpathOfNearestAncestor(target);
    }
    if (hops >= MAX_SYMLINK_HOPS) {
      throw err;
    }
    const linkDir = await realpathWithVfsFallback(path.dirname(target));
    return realpathAllowingMissingLeaf(
      path.resolve(linkDir, await readlink(target)),
      hops + 1
    );
  }
};

// Throws when resolved path names repository metadata. Also checks the real path,
// so in-repo symlinks to .lore/ are refused.
export const assertNotMetadataPath = async (
  root: string,
  resolved: string
): Promise<void> => {
  if (hasMetadataSegment(root, resolved)) {
    throw new Error("Path is inside repository metadata");
  }
  const realTarget = await realpathAllowingMissingLeaf(resolved);
  const realRoot = await realpathRootCached(root);
  // Reconciled (see reconcileRealPaths), so a form mismatch can't hide a
  // target that genuinely is in metadata. No reconciled pair just means
  // containment can't be shown here, a real escape included — not this
  // function's job either way; resolveInsideDirectory and whatever opens
  // the file are what refuse that.
  const reconciled = await reconcileRealPaths(
    root,
    realRoot,
    resolved,
    realTarget
  );
  if (
    reconciled &&
    hasMetadataSegment(reconciled.realRoot, reconciled.realTarget)
  ) {
    throw new Error("Path is inside repository metadata");
  }
};

// For handlers that read, write or export repository content on the renderer's
// behalf: confined to the repository like any path, and never its metadata.
// Main's own reads of .lore files compose their paths and do not use this.
export const resolveRepositoryContentPath = async (
  root: string,
  relativePath: string,
  options?: Parameters<typeof resolveInsideDirectory>[2]
): Promise<string> => {
  const resolved = await resolveInsideDirectory(root, relativePath, options);
  await assertNotMetadataPath(root, resolved);
  return resolved;
};
