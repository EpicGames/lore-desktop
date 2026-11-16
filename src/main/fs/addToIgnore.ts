// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile, writeFile } from "fs/promises";
import { join } from "path";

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

// Appends the pattern to the target ignore file, writing it back. Returns the
// file name written, or null when unchanged. Caller must validate relativePath
// stays inside the repo (resolveInsideDirectory).
export const writeIgnorePattern = async (
  repositoryPath: string,
  relativePath: string,
  isDirectory: boolean
): Promise<string | null> => {
  const readIfExists = async (name: string): Promise<string | null> => {
    try {
      return await readFile(join(repositoryPath, name), "utf-8");
    } catch (error) {
      // Only absence may read as "no file". Swallowing perms/lock/EISDIR would
      // make the append run against null and truncate every existing rule.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  };

  const loreignore = await readIfExists(".loreignore");
  const urcignore = await readIfExists(".urcignore");
  const targetName = resolveIgnoreFileName(
    loreignore !== null,
    urcignore !== null
  );
  const currentContent = targetName === ".loreignore" ? loreignore : urcignore;

  const pattern = buildIgnorePattern(relativePath, isDirectory);
  const nextContent = appendIgnorePattern(currentContent, pattern);
  if (nextContent === null) return null;

  await writeFile(join(repositoryPath, targetName), nextContent);
  return targetName;
};
