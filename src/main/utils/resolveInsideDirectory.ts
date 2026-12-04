// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  lstat as lstatCb,
  lstatSync,
  realpath as realpathCb,
  realpathSync,
  stat as statCb,
} from "fs";
import path from "path";
import { promisify } from "util";

// .native matches how the repo/temp roots are canonicalized upstream
// (normalizeRepositoryPath); fs/promises has no .native, so promisify it.
// realpathNativeOnly, realpathWithVfsFallback, realpathRootCached and
// resolveInsideDirectory are async so the symlink check on renderer-supplied
// repo paths never blocks the Electron main thread — the realpath syscall is
// a network round-trip on SMB/UNC-mounted repos. isRealPathInside is the one
// synchronous exception; see its comment.
const realpathNativeOnly = promisify(realpathCb.native);
const realpathPortable = promisify(realpathCb);
const lstat = promisify(lstatCb);
const stat = promisify(statCb);

// A VFS mount (SWFS, FUSE) can reject the OS-native realpath call with
// ENOENT/ENOTDIR while the portable realpath, readdir and lstat all succeed
// on the same path. Falling back keeps these mounts listable without
// weakening the symlink-escape check: the portable call still follows
// symlinks and still fails for a genuinely missing path. Used well beyond the
// file tree — every caller that resolves a renderer- or plugin-supplied path
// shares this (protocol handler, view rules, plugin scopes).
//
// lstat first: ENOENT/ENOTDIR from the native call can also mean the path is
// genuinely missing (e.g. the ancestor walk below probes parents on purpose),
// in which case the portable call would fail too — an extra round-trip worth
// skipping on a slow SMB/UNC-mounted repo. Only pay for the portable call once
// lstat shows there is something there to resolve.
export const realpathWithVfsFallback = async (
  target: string
): Promise<string> => {
  try {
    return await realpathNativeOnly(target);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") {
      throw err;
    }
    try {
      await lstat(target);
    } catch {
      throw err;
    }
    return await realpathPortable(target);
  }
};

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
  const real = await realpathWithVfsFallback(directory);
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

// realRoot and realTarget can each independently resolve through the native
// call or its portable fallback above, and on a VFS mount those two methods
// can return different spellings of the same real path: native expands
// Windows' 8.3 short names, portable does not, so it only ever preserves
// whatever form its input already had. That means re-resolving realRoot and
// realTarget themselves through the portable call (as a previous version of
// this function did) can never fix a mismatch: whichever side is already
// short stays short, and whichever is already long stays long, since
// portable never shortens or expands either one. A root that resolved
// natively compared against a target that fell back to portable would then
// read every contained path as an escape — and a caller that goes on to
// check the relative path for a metadata segment (hasMetadataSegment) gets
// garbage instead, the opposite direction: a target that genuinely is inside
// metadata could go undetected.
//
// The only reliable fix is to go back to root and target — the original,
// pre-resolution strings each side's realpath call actually received — and
// resolve both of those through the portable call. Since target is always
// built by joining onto root (or a path derived the same way), the two share
// the same literal spelling up to their common prefix before either is
// resolved; portable preserving that spelling on both sides is what makes
// them comparable again, regardless of whether it happens to be short or
// long. A genuine escape still fails that comparison too, so this never
// admits a path that truly is outside.
export const reconcileRealPaths = async (
  root: string,
  realRoot: string,
  target: string,
  realTarget: string
): Promise<{ realRoot: string; realTarget: string } | null> => {
  if (isPathInside(realRoot, realTarget)) {
    return { realRoot, realTarget };
  }
  const [portableRoot, portableTarget] = await Promise.all([
    realpathPortable(root).catch(() => null),
    realpathPortable(target).catch(() => null),
  ]);
  if (portableRoot === null || portableTarget === null) {
    return null;
  }
  return isPathInside(portableRoot, portableTarget)
    ? { realRoot: portableRoot, realTarget: portableTarget }
    : null;
};

export const isRealPathInsideRoot = async (
  root: string,
  realRoot: string,
  target: string,
  realTarget: string
): Promise<boolean> =>
  (await reconcileRealPaths(root, realRoot, target, realTarget)) !== null;

// reconcileRealPaths's shared-literal-prefix assumption needs target to be
// derived by joining onto root (or resolved the same way). It does not hold
// for a path supplied independently of root, like an OS folder picker's
// result or a dropped zip's path checked against a protected root: if root
// happens to be stored in one alias (say, a short form) and target in
// another (the long form the picker returned), portable preserves each
// one's own spelling and they never converge, even though the real
// directories may be the same or nested. For that case, proves containment
// by physical identity instead of spelling: stat resolves the full path,
// symlinks included, for whatever string it is given, so walking target's
// real ancestors and comparing dev/ino to root's own needs no realpath call
// (native or portable) at all.
//
// Fails closed, not the same way in both directions: root not existing at
// all means there is nothing to be inside of, so that reads as a confirmed
// false. A missing ancestor partway up target's walk, or a filesystem that
// reports no usable inode (dev/ino 0) for root, proves nothing either way;
// every caller here is a forbidden-root check that only refuses on true, so
// an unproven result has to read as true (treat as possibly inside) rather
// than false (treat as confirmed outside), or it would let a path through
// that nothing ever actually cleared.
//
// target must already be fully resolved (no intermediate symlinks left in
// it). stat resolves symlinks in whatever full string it is given, but the
// walk's next ancestor comes from path.dirname on that same string, which
// is lexical: if a component partway through target is a symlink, the
// ancestor after it steps off the real tree the symlink led to and onto the
// lexical one instead, and can miss a root the target is genuinely inside.
// root has no such requirement — only its own final identity is read, never
// walked — so it is fine to pass it exactly as configured, aliased or not.
export const isPhysicallyInside = async (
  root: string,
  target: string
): Promise<boolean> => {
  let rootStats;
  try {
    rootStats = await stat(root);
  } catch {
    // Nothing exists to be inside of.
    return false;
  }
  if (rootStats.ino === 0) {
    // Unproven, not confirmed outside: see the comment above.
    return true;
  }
  let current = path.resolve(target);
  while (true) {
    let currentStats;
    try {
      currentStats = await stat(current);
    } catch {
      // Unproven too; same as the ino-0 case above.
      return true;
    }
    if (
      currentStats.dev === rootStats.dev &&
      currentStats.ino === rootStats.ino
    ) {
      return true;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
};

// Tolerant replacement for `realTarget === expected` when expected was built
// by joining a literal suffix onto realRoot (an id-derived path, matched for
// exact identity before an uninstall/replace deletes it): same mismatch risk
// as isRealPathInsideRoot, fixed the same way. suffix comes from realRoot,
// not root, since expected was built by the caller from whichever form
// realpathWithVfsFallback happened to give it for root — the two already
// share a spelling, so no reconciliation is needed for that part.
export const isReconciledPathEqual = async (
  root: string,
  realRoot: string,
  expected: string,
  target: string,
  realTarget: string
): Promise<boolean> => {
  const reconciled = await reconcileRealPaths(
    root,
    realRoot,
    target,
    realTarget
  );
  if (!reconciled) {
    return false;
  }
  const suffix = path.relative(realRoot, expected);
  return reconciled.realTarget === path.join(reconciled.realRoot, suffix);
};

// Sync mirror of realpathWithVfsFallback, for callers that cannot await (see
// isRealPathInside below). Exported too: plugin discovery at startup is
// fully synchronous end to end and would gain nothing from going async for
// this one call.
export const realpathSyncWithVfsFallback = (target: string): string => {
  try {
    return realpathSync.native(target);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") {
      throw err;
    }
    try {
      lstatSync(target);
    } catch {
      throw err;
    }
    return realpathSync(target);
  }
};

// isPathInside on the real inodes: a lexically-inside path can still sit
// outside the root through an intermediate symlink ("dist" -> ../../elsewhere),
// which lstat on the leaf cannot see. Both sides go through the sync VFS
// fallback above, not realpathSync.native alone, so a mount where native
// rejects but portable works doesn't read a built plugin as escaping. Then
// isRealPathInsideRootSync reconciles root and target against each other —
// root and target can independently land on native vs. portable and come
// back in different spellings (see its comment above), which a plain
// isPathInside on the two fallback results would misread as an escape.
//
// Sync, unlike the helpers above, because its callers are: require()'s
// resolution and the dev plugin built-output check are synchronous and already
// block on the same folder (require, lstat), so an async realpath would not
// unblock the main thread. Not for renderer-supplied repo paths — use
// resolveInsideDirectory there. Fails closed — an unresolvable side is not
// proven contained.
export const isRealPathInside = (root: string, target: string): boolean => {
  try {
    const realRoot = realpathSyncWithVfsFallback(root);
    const realTarget = realpathSyncWithVfsFallback(target);
    return isRealPathInsideRootSync(root, realRoot, target, realTarget);
  } catch {
    return false;
  }
};

// Sync counterpart to isRealPathInsideRoot — same reconcile-the-originals
// fix as reconcileRealPaths above, needed here because the sync caller
// (plugin discovery) can't await.
export const isRealPathInsideRootSync = (
  root: string,
  realRoot: string,
  target: string,
  realTarget: string
): boolean => {
  if (isPathInside(realRoot, realTarget)) {
    return true;
  }
  let portableRoot: string;
  let portableTarget: string;
  try {
    portableRoot = realpathSync(root);
    portableTarget = realpathSync(target);
  } catch {
    return false;
  }
  return isPathInside(portableRoot, portableTarget);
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
    realTarget = await realpathWithVfsFallback(lexical);
  } catch (err) {
    // ENOENT/ENOTDIR: leaf can't exist yet — recoverable. ELOOP/EACCES: rethrow.
    const code = (err as NodeJS.ErrnoException).code;
    if (options.allowMissing && (code === "ENOENT" || code === "ENOTDIR")) {
      realTarget = await realpathOfNearestAncestor(lexical);
    } else {
      throw err;
    }
  }

  if (!(await isRealPathInsideRoot(directory, realRoot, lexical, realTarget))) {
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
      const real = await realpathWithVfsFallback(existing);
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
