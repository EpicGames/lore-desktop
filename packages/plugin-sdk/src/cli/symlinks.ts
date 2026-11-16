// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lstatSync } from "node:fs";

import { CliCommandError } from "./args";

import type { Stats } from "node:fs";

// Returns null when the path does not exist; every other error propagates.
export function lstatOrNull(absPath: string): Stats | null {
  try {
    return lstatSync(absPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// build writes through and pack reads through the paths it is given, and a
// cloned plugin controls what is on disk at those paths. A symbolic link there
// would redirect the write or the archive outside the plugin directory, so it
// is refused rather than resolved.
export function assertNotSymlink(
  absPath: string,
  rel: string,
  action: string
): void {
  if (lstatOrNull(absPath)?.isSymbolicLink()) {
    throw new CliCommandError(
      `${rel} is a symbolic link; refusing to ${action} through it (${absPath}).`
    );
  }
}
