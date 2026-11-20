// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lstat } from "fs/promises";

import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import log from "electron-log";

import {
  findKnownRepository,
  forgetKnownRepository,
} from "./repositoryRegistry";
import { removeRecentProject } from "../database/database";
import { displayPath } from "../utils/displayPath";

import type { RepositoryActionResult } from "@shared/fs";

// The SDK status read below blocks on a dead network share until the OS gives
// up, which would leave the renderer's delete pending; bounded so it refuses
// instead. Generous because a large repository's status is legitimately slow.
export const REPOSITORY_CHECK_TIMEOUT_MS = 30_000;

async function isRepositoryWithin(
  repoPath: string,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      log.warn(
        `Repository check timed out after ${REPOSITORY_CHECK_TIMEOUT_MS / 1000} s; abandoned (the status call may still be running), not deleting (${displayPath(repoPath)})`
      );
      resolve(false);
    }, REPOSITORY_CHECK_TIMEOUT_MS);
  });
  return Promise.race([
    isRepository(repoPath).catch(() => false),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

export interface DeleteConfirmation {
  shownPath: string;
  // null when main could not count them.
  uncommittedChanges: number | null;
}

export interface DeleteRepositoryDeps {
  isRepository: (repoPath: string) => Promise<boolean>;
  countUncommittedChanges: (repoPath: string) => Promise<number | null>;
  // Main's own native dialog: the renderer's dialog is UI, not authority.
  confirm: (confirmation: DeleteConfirmation) => Promise<boolean>;
  // The OS Trash, never fs.rm: if the folder is swapped between the checks
  // and the move (a network share can do this), what moves is recoverable.
  moveToTrash: (repoPath: string) => Promise<void>;
}

interface DirectoryIdentity {
  dev: number;
  ino: number;
}

async function directoryIdentity(
  repoPath: string
): Promise<DirectoryIdentity | null> {
  try {
    const stats = await lstat(repoPath);
    if (stats.isSymbolicLink() || !stats.isDirectory()) return null;
    return { dev: stats.dev, ino: stats.ino };
  } catch {
    return null;
  }
}

function sameDirectory(a: DirectoryIdentity, b: DirectoryIdentity): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

// One confirmation per path at a time, so a second request cannot ride on a
// dialog the user is answering for the first.
const deletesInFlight: Record<string, true> = Object.create(null);

// The registry decides WHICH path; the SDK check still decides whether it is a
// repository now, because a registered path can since hold unrelated data. The
// folder's identity is taken before the user is asked and must be unchanged
// after, so the confirmation applies to the folder that was checked.
export async function deleteRepository(
  key: unknown,
  deps: DeleteRepositoryDeps
): Promise<RepositoryActionResult> {
  const repoPath = findKnownRepository(key);
  if (!repoPath) {
    log.warn("Refused to delete: not a known repository");
    return { ok: false, reason: "not-registered" };
  }
  if (deletesInFlight[repoPath]) {
    log.warn(`Refused to delete: already deleting (${displayPath(repoPath)})`);
    return { ok: false, reason: "busy" };
  }
  deletesInFlight[repoPath] = true;
  try {
    return await confirmAndTrash(key as string, repoPath, deps);
  } finally {
    delete deletesInFlight[repoPath];
  }
}

async function confirmAndTrash(
  key: string,
  repoPath: string,
  deps: DeleteRepositoryDeps
): Promise<RepositoryActionResult> {
  const checked = await checkedIdentity(repoPath, deps.isRepository);
  if (!checked) return { ok: false, reason: "not-a-repository" };

  const uncommittedChanges = await deps
    .countUncommittedChanges(repoPath)
    .catch(() => null);
  const confirmed = await deps
    .confirm({ shownPath: displayPath(repoPath), uncommittedChanges })
    .catch((error: unknown) => {
      log.error("Delete confirmation failed:", error);
      return false;
    });
  if (!confirmed) return { ok: false, reason: "declined" };

  // The dialog can stay open indefinitely; re-check everything it vouched for.
  const now = await checkedIdentity(repoPath, deps.isRepository);
  if (
    findKnownRepository(key) !== repoPath ||
    !now ||
    !sameDirectory(now, checked)
  ) {
    log.warn(
      `Refused to delete: the folder changed while the user was asked (${displayPath(repoPath)})`
    );
    return { ok: false, reason: "changed" };
  }

  try {
    await deps.moveToTrash(repoPath);
  } catch (error) {
    // No fallback to a permanent delete: the user agreed to a recoverable one.
    log.error(
      `Failed to move the repository to the Trash (${displayPath(repoPath)}):`,
      error
    );
    return { ok: false, reason: "trash-failed" };
  }
  // The folder is gone, so the delete succeeded: reporting otherwise would
  // leave the renderer listing it. Stale bookkeeping is only logged.
  // A confirmed legacy entry is filed under two keys (repositoryRegistry.ts).
  bestEffort("drop the registry row", () => forgetKnownRepository(key));
  const canonicalKey = hashRepositoryPath(repoPath);
  if (canonicalKey !== key) {
    bestEffort("drop the canonical registry row", () =>
      forgetKnownRepository(canonicalKey)
    );
  }
  bestEffort("drop the recent-projects entry", () =>
    removeRecentProject(repoPath)
  );
  return { ok: true };
}

async function checkedIdentity(
  repoPath: string,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<DirectoryIdentity | null> {
  // Taken on both sides of the SDK check, so the check vouches for this folder.
  const before = await directoryIdentity(repoPath);
  const isRepo =
    before !== null && (await isRepositoryWithin(repoPath, isRepository));
  const identity = isRepo ? await directoryIdentity(repoPath) : null;
  if (!before || !identity || !sameDirectory(before, identity)) {
    log.warn(
      `Refused to delete: not a valid repository (${displayPath(repoPath)})`
    );
    return null;
  }
  return identity;
}

function bestEffort(what: string, step: () => void): void {
  try {
    step();
  } catch (error) {
    log.error(`Deleted the repository but failed to ${what}:`, error);
  }
}
