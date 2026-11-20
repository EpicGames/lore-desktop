// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-repository temp directory main owns and confines fileWrite.output to.
// In its own module so loreInvokePolicy can confine paths here without
// importing fs.ts (electron, watcher, uasset worker).

import { mkdtempSync, rmSync } from "fs";
import os from "os";
import path from "path";

let tmpFilesDir: string | null = null;

// A fresh, private (0700) directory per load and per app instance. A name
// derived from the repository would be shared by two repositories with the
// same folder name and by concurrent instances, and predictable to anything
// else on the machine.
export function createTmpFilesDir(repositoryPath: string): string {
  removeTmpFilesDir();
  const repoName = path.basename(repositoryPath).replace(/[^\w.-]/g, "_");
  tmpFilesDir = mkdtempSync(
    path.join(os.tmpdir(), `lore-desktop-${repoName}-`)
  );
  return tmpFilesDir;
}

// "" while no repository is loaded: no directory to write into; callers treat as refusal.
export function getTmpFilesDir(): string {
  return tmpFilesDir ?? "";
}

// Recursive: the directory is this load's alone, so whatever is left in it is
// ours to remove. Forgotten even on failure, so the next load starts clean.
export function removeTmpFilesDir(): void {
  if (!tmpFilesDir) return;
  try {
    rmSync(tmpFilesDir, { recursive: true, force: true });
  } catch {
    // Ignore errors during cleanup
  }
  tmpFilesDir = null;
}
