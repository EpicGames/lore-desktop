// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { statSync } from "fs";
import path from "path";

import { REPOSITORY_METADATA_FOLDER_NAMES } from "@shared/fs";

// Repository announces itself with .lore (or .urc from before the rename).
// Cheap and spoofable: only decides whether a folder may be opened, not
// whether it may be deleted (DELETE_REPOSITORY checks with the SDK instead).
// stat, not lstat: a symlinked metadata folder still counts.
function isDirectory(target: string): boolean {
  try {
    return statSync(target).isDirectory();
  } catch {
    // Missing, or `directory` is itself a file (ENOTDIR): not a repository.
    return false;
  }
}

export function hasRepositoryMarker(directory: string): boolean {
  return REPOSITORY_METADATA_FOLDER_NAMES.some((name) =>
    isDirectory(path.join(directory, name))
  );
}
