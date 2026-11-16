// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Defensive caps against a malformed or hostile view file or selection, not a
// product limit — a real view is tens of lines. Shared so main's writes and
// reads and the renderer's store reads enforce the same numbers.
export const MAX_VIEW_RULES = 2000;
export const MAX_VIEW_FILE_BYTES = 1_000_000;

// Shared by the renderer's remote view-file read (storageGet bytes) and
// main's local view-file read (Load file...): a trailing newline, common in
// hand-authored view files, would otherwise round-trip through writeViewFile
// as an extra empty rule.
export function splitViewFileContent(content: string): string[] {
  return content.split("\n").filter((line) => line.length > 0);
}
