// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Stats } from "fs";
import { lstat, readdir, stat } from "fs/promises";
import path from "path";

import { isExpandableNode, REPOSITORY_METADATA_FOLDER_NAMES } from "@shared/fs";

import {
  hasMetadataSegment,
  isMetadataDirName,
} from "../utils/repositoryMetadataPath";
import {
  reconcileRealPaths,
  realpathRootCached,
  realpathWithVfsFallback,
} from "../utils/resolveInsideDirectory";

import type { FsNode } from "@shared/fs";

const unifyPath = (path: string) =>
  path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");

// A directory bounded by its own .lore/.urc is a separate repository (Core
// since 0.10.0): status, diff and stage stop at that boundary, so this tree
// does too. Two targeted stats beat a readdir for checking one name.
async function hasNestedRepositoryMarker(dirPath: string): Promise<boolean> {
  for (const marker of REPOSITORY_METADATA_FOLDER_NAMES) {
    try {
      const markerStat = await lstat(path.join(dirPath, marker));
      if (markerStat.isDirectory()) return true;
    } catch {
      // Marker absent under this name; keep checking the others.
    }
  }
  return false;
}
export async function readDirTree(
  root: string,
  depth: number,
  repositoryPath: string,
  insideSymlink = false,
  // Repo root's realpath, resolved once at the top level and threaded through
  // the recursion (it's constant for the whole traversal). null (root
  // unresolvable) means "every symlink escapes" downstream — fail closed.
  realRoot?: string | null
): Promise<FsNode[]> {
  if (realRoot === undefined) {
    try {
      realRoot = await realpathRootCached(repositoryPath);
    } catch {
      realRoot = null;
    }
  }

  const maxDepth = Math.max(0, depth ?? 0);

  let entries: string[];
  try {
    entries = await readdir(root);
  } catch (err) {
    return [
      {
        name: path.basename(root),
        fullPath: root,
        relativePath: unifyPath(path.relative(repositoryPath, root)),
        type: "other",
        error: (err as Error).message ?? String(err),
      },
    ];
  }

  const results: FsNode[] = [];

  for (const entry of entries) {
    const full = path.join(root, entry);
    const relative = unifyPath(path.relative(repositoryPath, full));

    // Metadata (.lore, .urc, .git) at any depth is refused by the file
    // handlers, so it is never listed either. A nested repository is still
    // detected by its marker, not by listing it.
    if (isMetadataDirName(entry)) continue;

    let lst: Stats;
    try {
      lst = await lstat(full);
    } catch (err) {
      results.push({
        name: entry,
        fullPath: full,
        relativePath: relative,
        type: "other",
        error: (err as Error).message ?? String(err),
      });
      continue;
    }

    // Determine type
    const node: FsNode = {
      name: entry,
      fullPath: full,
      relativePath: relative,
      type: lst.isSymbolicLink()
        ? "symlink"
        : lst.isDirectory()
          ? "directory"
          : lst.isFile()
            ? "file"
            : "other",
    };

    if (insideSymlink) {
      node.isInsideSymlink = true;
    }

    // Resolve symlink target
    if (node.type === "symlink") {
      try {
        // Fail closed: null root (unresolvable) counts as escaping.
        const realTarget = await realpathWithVfsFallback(full);
        // Reconciled, not the raw pair: hasMetadataSegment's relative-path
        // check needs consistent forms too, not just the escape check below
        // (see reconcileRealPaths).
        const reconciled =
          realRoot === null
            ? null
            : await reconcileRealPaths(
                repositoryPath,
                realRoot,
                full,
                realTarget
              );
        // A link into metadata is treated like an escape: no target, no
        // listing of its contents.
        const escapesRepo =
          !reconciled ||
          hasMetadataSegment(reconciled.realRoot, reconciled.realTarget);

        // Omit symlinkTarget for escaping links so the renderer can't map the
        // host filesystem.
        if (!escapesRepo && reconciled) {
          node.symlinkTarget = unifyPath(
            path.relative(reconciled.realRoot, reconciled.realTarget)
          );
        }

        if (escapesRepo) {
          // "other", not "directory": an escaping dir-link marked expandable
          // would offer an expand that only ever throws "Path escapes".
          node.symlinkTargetType = "other";
        } else {
          // Determine what the symlink points to
          const targetStats = await stat(full);
          node.symlinkTargetType = targetStats.isDirectory()
            ? "directory"
            : targetStats.isFile()
              ? "file"
              : "other";

          if (node.symlinkTargetType === "directory") {
            if (await hasNestedRepositoryMarker(full)) {
              // Same boundary as a physical directory: a symlink into a
              // separate repository doesn't expose its contents either.
              node.isNestedRepository = true;
            } else if (maxDepth > 0) {
              // Recurse into in-repo directory symlinks only.
              try {
                node.children = await readDirTree(
                  full,
                  maxDepth - 1,
                  repositoryPath,
                  true,
                  realRoot
                );
              } catch (err) {
                node.error = (err as Error).message ?? String(err);
              }
            }
          }
        }
      } catch {
        // Dangling symlink or unresolvable target
        node.symlinkTargetType = "other";
      }
    }

    // Recurse into directories, unless this one is its own repository.
    if (node.type === "directory") {
      if (await hasNestedRepositoryMarker(full)) {
        // A directory the parent's revision still tracks keeps this flag
        // too — the badge means "separate repository", not "untracked
        // here"; reconciling the two is a follow-up.
        node.isNestedRepository = true;
      } else if (maxDepth > 0) {
        try {
          node.children = await readDirTree(
            full,
            maxDepth - 1,
            repositoryPath,
            insideSymlink,
            realRoot
          );
        } catch (err) {
          node.error = (err as Error).message ?? String(err);
        }
      }
    }

    results.push(node);
  }

  results.sort((a, b) => {
    const rank = (n: FsNode) => {
      // Sorts with other folders despite isExpandableNode saying no — it's
      // non-expandable because it's a boundary, not because it reads like a file.
      if (isExpandableNode(n) || n.isNestedRepository) return 0;
      if (
        n.type === "file" ||
        (n.type === "symlink" && n.symlinkTargetType === "file")
      )
        return 1;
      return 2;
    };
    const r = rank(a) - rank(b);
    return r !== 0 ? r : a.name.localeCompare(b.name);
  });

  return results;
}
