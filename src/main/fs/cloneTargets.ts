// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readdirSync } from "fs";
import { lstat, mkdir, rm } from "fs/promises";
import path from "path";

import { normalizeRepositoryPath } from "../utils/normalizeRepositoryPath";

// An interrupted clone leaves a directory that is not yet a valid repository,
// so DELETE_REPOSITORY (which gates on repositoryStatus) refuses to remove it
// and the next attempt fails with "already exists". Main records the targets
// it handed to repositoryClone itself, so the renderer can only ask to clean a
// path main watched a clone write into — never an arbitrary directory.
//
// Ownership is decided once, before the first attempt writes anything: an
// absent target is the clone's to remove, an existing empty one only to empty
// (the folder is the user's), and anything else is not the clone's at all.
type CloneOwnership = "created" | "emptied" | "none";

// `owner` is one clone request across all its retries. Exclusive so two
// overlapping requests for the same path (both can pass the renderer's
// preflight) can never clean up each other's files.
interface CloneTarget {
  owner: string;
  ownership: CloneOwnership;
  running: boolean;
}

const cloneTargets: Record<string, CloneTarget> = Object.create(null);

// cloneOwner is a renderer-chosen string; scoped by the sending view so one
// view cannot name another's clone to clean up, take over or block it.
export function scopedCloneOwner(senderId: number, owner: string): string {
  return `${senderId}\u0000${owner}`;
}

// Canonicalise the parent only: the target is absent at register time and
// present at cleanup time, and realpath'ing it would yield two keys for one
// clone (macOS /var/… vs /private/var/…). Leaving the last segment unresolved
// also keeps the symlink check below meaningful.
function cloneTargetKey(repositoryPath: string): string {
  const resolved = path.resolve(repositoryPath);
  const parent = path.dirname(resolved);
  if (parent === resolved) return resolved;
  return path.join(normalizeRepositoryPath(parent), path.basename(resolved));
}

function decideOwnership(target: string): CloneOwnership {
  if (!existsSync(target)) return "created";
  try {
    return readdirSync(target).length === 0 ? "emptied" : "none";
  } catch {
    // Not a readable directory: we can't prove it is ours.
    return "none";
  }
}

// Returns a refusal message instead of throwing so the invoke handler can
// report it as an ordinary failed clone.
export function beginCloneAttempt(
  repositoryPath: string,
  owner: string
): string | undefined {
  if (!repositoryPath) return undefined;
  const key = cloneTargetKey(repositoryPath);
  const current = cloneTargets[key];
  if (current?.running && current.owner !== owner) {
    return `Another clone is already writing to ${repositoryPath}`;
  }
  // A retry re-registers after the previous attempt's partial download is on
  // disk; re-deciding then would lock the loop out of its own leftovers. An
  // idle entry from another request is a failed clone whose cleanup didn't
  // finish, so its leftovers are inherited — except a "none" verdict, which
  // may be stale now.
  const ownership =
    current && current.ownership !== "none"
      ? current.ownership
      : decideOwnership(key);
  cloneTargets[key] = { owner, ownership, running: true };
  return undefined;
}

// A finished clone is a real repository: drop the cleanup authority so the only
// remaining way to delete it is DELETE_REPOSITORY.
export function endCloneAttempt(
  repositoryPath: string,
  owner: string,
  succeeded: boolean
): void {
  if (!repositoryPath) return;
  const key = cloneTargetKey(repositoryPath);
  const current = cloneTargets[key];
  if (current?.owner !== owner) return;
  if (succeeded) delete cloneTargets[key];
  else current.running = false;
}

export async function deletePartialCloneTarget(
  repositoryPath: string,
  owner: string
): Promise<void> {
  const key = cloneTargetKey(repositoryPath);
  const target = cloneTargets[key];
  if (!target) {
    throw new Error(
      `Refused to clean up: no clone wrote to this path (${repositoryPath})`
    );
  }
  if (target.owner !== owner || target.running) {
    throw new Error(
      `Refused to clean up: another clone owns this path (${repositoryPath})`
    );
  }
  if (target.ownership === "none") {
    throw new Error(
      `Refused to clean up: the target already held files before the clone (${repositoryPath})`
    );
  }

  // Only "already gone" counts as clean; any other lstat failure must surface,
  // or the retry would run into the leftovers.
  const stats = await lstat(key).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (stats) {
    // Recursing through a symlink would delete files outside anything the
    // clone created.
    if (stats.isSymbolicLink() || !stats.isDirectory()) {
      throw new Error(
        `Refused to clean up: not a plain directory (${repositoryPath})`
      );
    }
    // Remove the directory itself rather than enumerating its entries: if it
    // is swapped for a symlink after the lstat, rm unlinks the link instead of
    // following it. An "emptied" target is then recreated in place.
    await rm(key, { recursive: true, force: true });
    if (target.ownership === "emptied") {
      await mkdir(key, { mode: stats.mode & 0o7777 });
    }
  }

  delete cloneTargets[key];
}
