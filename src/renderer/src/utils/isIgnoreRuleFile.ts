// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Ignore-rule files can live in any directory, not just the repo root
// (matches IGNORE_FILE_NAMES in repositoryFsMiddleware.ts), so match by
// basename rather than a fixed path.
const IGNORE_RULE_FILE_NAMES: Record<string, true> = {
  ".loreignore": true,
  ".urcignore": true,
};

const baseName = (path: string): string =>
  path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

export const isIgnoreRuleFile = (path: string): boolean =>
  IGNORE_RULE_FILE_NAMES[baseName(path)] === true;
