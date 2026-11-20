// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { constants } from "fs";
import { lstat, type FileHandle } from "fs/promises";
import { join } from "path";

import { openRegularFileNoFollow } from "./openRegularFileNoFollow";

// Ignore files are glob syntax, so a file literally named `data[1].json` would
// otherwise write a character class matching `data1.json` instead.
const escapeIgnoreGlob = (value: string): string =>
  value.replace(/[*?[\]]/g, "\\$&");

// Anchored gitignore pattern: leading slash targets this exact item; trailing
// slash for directories. Normalizes separators and escapes glob syntax so the
// rule matches the literal name.
export const buildIgnorePattern = (
  relativePath: string,
  isDirectory: boolean,
  isWindows: boolean = process.platform === "win32"
): string => {
  // POSIX filenames may contain newlines; writing one would split the pattern
  // into a second, arbitrary ignore rule that hides unrelated files. Refuse.
  if (/[\r\n]/.test(relativePath)) {
    throw new Error(`Ignore pattern cannot contain a newline: ${relativePath}`);
  }

  // On Windows `\` is always a separator (it is illegal in a filename); on
  // POSIX it is a legal filename char indistinguishable from a separator here,
  // so neither normalizing nor escaping it can be correct. Refuse instead.
  if (!isWindows && relativePath.includes("\\")) {
    throw new Error(
      `Ignore pattern cannot contain a backslash: ${relativePath}`
    );
  }

  const normalized = relativePath
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  // Gitignore strips an unescaped trailing space, so a file named "foo " would
  // produce a rule matching "foo".
  const anchored = `/${escapeIgnoreGlob(normalized)}`.replace(/ $/, "\\ ");
  return isDirectory ? `${anchored}/` : anchored;
};

// Precedence: .loreignore, else .urcignore (legacy), else create .loreignore.
export const resolveIgnoreFileName = (
  hasLoreignore: boolean,
  hasUrcignore: boolean
): string => {
  if (hasLoreignore) return ".loreignore";
  if (hasUrcignore) return ".urcignore";
  return ".loreignore";
};

// Returns content with the pattern appended, or null if already present.
// Handles a missing file (null) and a missing trailing newline.
export const appendIgnorePattern = (
  content: string | null,
  pattern: string
): string | null => {
  const existing = content ?? "";
  // Trim both sides: an escaped trailing space ("/foo\ ") must still match the
  // same rule already in the file.
  const alreadyPresent = existing
    .split("\n")
    .some((line) => line.trim() === pattern.trim());
  if (alreadyPresent) return null;

  if (existing.length === 0) return `${pattern}\n`;
  const separator = existing.endsWith("\n") ? "" : "\n";
  return `${existing}${separator}${pattern}\n`;
};

const entryExists = async (filePath: string): Promise<boolean> => {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    // Only absence may read as "no file". Swallowing perms/lock errors would
    // pick the wrong ignore file or create one beside an unreadable original.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
};

// Appends the pattern to the target ignore file. Returns the file name written,
// or null when unchanged. Caller must validate relativePath stays inside the
// repo (resolveInsideDirectory). The ignore file itself is repository content,
// so it is opened without following a symlink: a committed `.loreignore` link
// would otherwise append to a file outside the repository, or create its
// target when dangling.
export const writeIgnorePattern = async (
  repositoryPath: string,
  relativePath: string,
  isDirectory: boolean
): Promise<string | null> => {
  const pattern = buildIgnorePattern(relativePath, isDirectory);

  // lstat, not stat: a symlink counts as present, so a linked .loreignore is
  // refused below rather than skipped in favour of .urcignore.
  const targetName = resolveIgnoreFileName(
    await entryExists(join(repositoryPath, ".loreignore")),
    await entryExists(join(repositoryPath, ".urcignore"))
  );
  const targetPath = join(repositoryPath, targetName);

  let handle: FileHandle;
  try {
    handle = await openRegularFileNoFollow(targetPath, constants.O_RDWR);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    handle = await openRegularFileNoFollow(
      targetPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL
    );
  }

  try {
    const { size } = await handle.stat();
    const currentContent =
      size > 0 ? await handle.readFile({ encoding: "utf-8" }) : null;
    const nextContent = appendIgnorePattern(currentContent, pattern);
    if (nextContent === null) return null;

    // Write only the appended suffix at the end of the file: existing rules are
    // never rewritten, so a failed write cannot truncate them.
    const suffix = nextContent.slice(currentContent?.length ?? 0);
    await handle.write(suffix, size, "utf-8");
    return targetName;
  } finally {
    await handle.close();
  }
};
