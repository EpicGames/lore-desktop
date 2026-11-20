// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { constants, type Stats } from "fs";
import { lstat, open, type FileHandle } from "fs/promises";

// Windows defines no O_NOFOLLOW, so there the lstat pre-check is the only guard
// and a symlink swapped in between lstat and open is followed. That needs a
// local process racing us, which the threat model leaves out of scope.
const O_NOFOLLOW = constants.O_NOFOLLOW ?? 0;

const refuse = (filePath: string, reason: string): Error =>
  new Error(`Refusing to open ${filePath}: ${reason}`);

// Opens `filePath` only if its leaf is a regular file, never through a symlink.
// A repository can commit a symlink (or a dangling one) at a path main writes
// to, which would otherwise redirect the write outside the repository.
// Ancestors are not checked: callers resolve them with resolveInsideDirectory.
// With O_CREAT a missing leaf is created; a dangling symlink is refused, never
// followed to create its target.
export const openRegularFileNoFollow = async (
  filePath: string,
  flags: number
): Promise<FileHandle> => {
  const creating = (flags & constants.O_CREAT) !== 0;

  // lstat first so a FIFO or device is refused before open can block on it.
  let stats: Stats | null = null;
  try {
    stats = await lstat(filePath);
  } catch (error) {
    if (!creating || (error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  if (stats?.isSymbolicLink()) throw refuse(filePath, "it is a symlink");
  if (stats && !stats.isFile()) {
    throw refuse(filePath, "it is not a regular file");
  }

  let handle: FileHandle;
  try {
    handle = await open(filePath, flags | O_NOFOLLOW);
  } catch (error) {
    // ELOOP: the leaf became a symlink after the lstat above.
    if ((error as NodeJS.ErrnoException).code === "ELOOP") {
      throw refuse(filePath, "it is a symlink");
    }
    throw error;
  }

  try {
    if (!(await handle.stat()).isFile()) {
      throw refuse(filePath, "it is not a regular file");
    }
  } catch (error) {
    await handle.close();
    throw error;
  }
  return handle;
};
