// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Conflict backups live outside the per-load temp root: initConflictFile reads
// the marker copy back after merge middleware has overwritten the working copy,
// and a merge can be resumed after a restart, when the temp root is gone.

import { createHash } from "crypto";
import { chmodSync, lstatSync, mkdirSync, realpathSync } from "fs";
import path from "path";

export const CONFLICT_BACKUPS_DIR = "conflict-backups";

let conflictBackupDir: string | null = null;

// Stable per repository so the next load finds the same backups.
export function createConflictBackupDir(
  userDataPath: string,
  repositoryPath: string
): string {
  conflictBackupDir = null;
  const root = path.join(userDataPath, CONFLICT_BACKUPS_DIR);
  const dir = path.join(root, conflictBackupId(repositoryPath));
  ensurePrivateDirectory(root);
  ensurePrivateDirectory(dir);
  conflictBackupDir = dir;
  return dir;
}

// "" while no repository is loaded or the directory was refused; callers treat as refusal.
export function getConflictBackupDir(): string {
  return conflictBackupDir ?? "";
}

// Leaves the backups on disk: merge abort, file reset and the merge commit
// remove them through REMOVE_TEMP_FILE.
export function forgetConflictBackupDir(): void {
  conflictBackupDir = null;
}

// Hashed so the folder name is fixed-length and carries no user path text.
// Realpath so a symlinked or differently spelled path to the same repository
// finds the same backups.
function conflictBackupId(repositoryPath: string): string {
  let canonicalPath: string;
  try {
    canonicalPath = realpathSync.native(repositoryPath);
  } catch {
    canonicalPath = path.resolve(repositoryPath);
  }
  return createHash("sha256").update(canonicalPath).digest("hex");
}

// One level at a time, not mkdirSync({ recursive: true }), which accepts a
// symlink already planted at the leaf. mkdir's mode does not apply to an
// existing directory, so an existing one is tightened to 0700.
// Residual TOCTOU: a same-user process can still swap a level after the check.
function ensurePrivateDirectory(dir: string): void {
  try {
    mkdirSync(dir, { mode: 0o700 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const stats = lstatSync(dir);
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error(
      `conflict backup path ${dir} is not a plain directory; refusing to use it`
    );
  }
  if (process.platform !== "win32" && (stats.mode & 0o777) !== 0o700) {
    chmodSync(dir, 0o700);
  }
}
