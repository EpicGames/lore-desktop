// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

import { REPOSITORY_METADATA_FOLDER_NAMES } from "@shared/fs";

import { realpathNative, realpathRootCached } from "./resolveInsideDirectory";

// Version-control metadata: Lore folders plus .git. Compared case-insensitively
// (macOS and Windows volumes usually are).
const METADATA_DIRS = new Set([...REPOSITORY_METADATA_FOLDER_NAMES, ".git"]);

// True when target (absolute, inside root) has a metadata directory as any segment below root.
const hasMetadataSegment = (root: string, target: string): boolean =>
  path
    .relative(path.resolve(root), path.resolve(target))
    .split(path.sep)
    .some((segment) => METADATA_DIRS.has(segment.toLowerCase()));

// Throws when resolved path names repository metadata. Also checks the real path,
// so in-repo symlinks to .lore/ are refused.
export const assertNotMetadataPath = async (
  root: string,
  resolved: string
): Promise<void> => {
  if (hasMetadataSegment(root, resolved)) {
    throw new Error("Path is inside repository metadata");
  }
  const realTarget = await realpathNative(resolved).catch(() => null);
  if (realTarget === null) {
    return;
  }
  const realRoot = await realpathRootCached(root);
  if (hasMetadataSegment(realRoot, realTarget)) {
    throw new Error("Path is inside repository metadata");
  }
};
