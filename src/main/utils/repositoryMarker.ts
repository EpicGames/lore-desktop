// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";
import path from "path";

// Repository announces itself with .lore (or .urc from before the rename).
// Cheap and spoofable: only decides whether a folder may be opened, not
// whether it may be deleted (DELETE_REPOSITORY checks with the SDK instead).
export function hasRepositoryMarker(directory: string): boolean {
  return (
    existsSync(path.join(directory, ".urc")) ||
    existsSync(path.join(directory, ".lore"))
  );
}
