// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { realpath as realpathCb, realpathSync } from "fs";
import path from "path";
import { promisify } from "util";

// .native matches how the repo/temp roots are canonicalized upstream
// (normalizeRepositoryPath); fs/promises has no .native, so promisify it.
// realpathNative, realpathRootCached and resolveInsideDirectory are async so
// the symlink check on renderer-supplied repo paths never blocks the Electron
// main thread — the realpath syscall is a network round-trip on SMB/UNC-mounted
// repos. isRealPathInside is the one synchronous exception; see its comment.
export const realpathNative = promisify(realpathCb.native);

// Session cache of directory -> realpath. The repo and temp roots are constant
// for a session, so we resolve each once instead of on every IPC call (each
// resolve is a round-trip on a network volume). Cleared on repo switch.
const rootRealpathCache = new Map<string, string>();

export const realpathRootCached = async (
  directory: string
): Promise<string> => {
  const cached = rootRealpathCache.get(directory);
  if (cached !== undefined) {
    return cached;
  }
  const real = await realpathNative(directory);
  rootRealpathCache.set(directory, real);
  return real;
};

export const clearRealpathRootCache = (): void => {
  rootRealpathCache.clear();
};

// True when `target` is `root` or lives beneath it. Both must be absolute paths
// resolved the same way. The trailing separator rejects prefix collisions
// ("/repo-evil" vs "/repo") and avoids "//" when root is a filesystem root.
export const isPathInside = (root: string, target: string): boolean => {
  if (target === root) {
    return true;
  }
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  return target.startsWith(rootWithSep);
};

// isPathInside on the real inodes: a lexically-inside path can still sit
// outside the root through an intermediate symlink ("dist" -> ../../elsewhere),
// which lstat on the leaf cannot see. Both sides are resolved (.native, as the
// roots are) so macOS's /var -> /private/var is not read as an escape.
//
// Sync, unlike the helpers above, because its callers are: require()'s
// resolution and the dev plugin built-output check are synchronous and already
// block on the same folder (require, lstat), so an async realpath would not
// unblock the main thread. Not for renderer-supplied repo paths — use
// resolveInsideDirectory there. Fails closed — an unresolvable side is not
// proven contained.
export const isRealPathInside = (root: string, target: string): boolean => {
  try {
    return isPathInside(realpathSync.native(root), realpathSync.native(target));
  } catch {
    return false;
  }
};

// Resolves `targetPath` against `directory` and asserts it stays inside.
//
// Two layers run by default:
//   1. lexical — rejects "../escape" before touching disk.
//   2. symlink-escape — a committed in-repo symlink can stay lexically inside
//      the root while its real inode is outside; realpath both sides (.native,
//      to match the roots' canonicalization) and re-check. Returns the lexical
//      path so callers keep link-vs-target semantics.
//
// Options:
//   lexicalOnly — skip the realpath check (and its syscall). For callers that
//     only return a path string to the renderer without a symlink-following
//     syscall (and may name a path that doesn't exist yet).
//   allowMissing — for write targets whose leaf may not exist: realpath the
//     nearest existing ancestor instead (the missing tail can't hold symlinks).
//     A dangling symlink leaf also passes, because Lore commands must be able
//     to name one; a caller that writes must open with openRegularFileNoFollow.
export const resolveInsideDirectory = async (
  directory: string,
  targetPath: string,
  options: { lexicalOnly?: boolean; allowMissing?: boolean } = {}
): Promise<string> => {
  // Renderer is untrusted: reject non-string and NUL-bearing paths up front.
  if (typeof targetPath !== "string") {
    throw new Error(`Path is not a string: ${String(targetPath)}`);
  }
  if (targetPath.includes("\0")) {
    throw new Error("Path contains a null byte");
  }

  const root = path.resolve(directory);
  const normalized = targetPath.startsWith("/") ? targetPath : `/${targetPath}`;
  const lexical = path.resolve(root, "." + normalized);

  if (!isPathInside(root, lexical)) {
    throw new Error(`Path escapes directory: ${targetPath}`);
  }

  if (options.lexicalOnly) {
    return lexical;
  }

  const realRoot = await realpathRootCached(directory);

  let realTarget: string;
  try {
    realTarget = await realpathNative(lexical);
  } catch (err) {
    // ENOENT/ENOTDIR: leaf can't exist yet — recoverable. ELOOP/EACCES: rethrow.
    const code = (err as NodeJS.ErrnoException).code;
    if (options.allowMissing && (code === "ENOENT" || code === "ENOTDIR")) {
      realTarget = await realpathOfNearestAncestor(lexical);
    } else {
      throw err;
    }
  }

  if (!isPathInside(realRoot, realTarget)) {
    throw new Error(`Path escapes directory: ${targetPath}`);
  }

  return lexical;
};

// Realpath the nearest existing ancestor, then re-attach the missing tail —
// whose segments don't exist, so none can be a symlink that escapes.
export const realpathOfNearestAncestor = async (
  target: string
): Promise<string> => {
  // Start at the parent — the leaf is already known missing.
  let existing = path.dirname(target);
  while (true) {
    try {
      const real = await realpathNative(existing);
      const tail = path.relative(existing, target);
      return tail ? path.join(real, tail) : real;
    } catch (err) {
      // Keep climbing past missing/under-a-file ancestors.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        throw err;
      }
      const parent = path.dirname(existing);
      if (parent === existing) {
        throw err;
      }
      existing = parent;
    }
  }
};
