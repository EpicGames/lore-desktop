// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Deepest folder holding both paths, by whole segments. Splits on either
// separator because watcher paths are native while repo-relative ones use "/".
export const commonFolder = (a: string, b: string): string => {
  if (a === b) return a;
  const sep = a.includes("\\") ? "\\" : "/";
  const as = a.split(/[\\/]/);
  const bs = b.split(/[\\/]/);
  let i = 0;
  while (i < as.length && i < bs.length && as[i] === bs[i]) i++;
  return as.slice(0, i).join(sep);
};
