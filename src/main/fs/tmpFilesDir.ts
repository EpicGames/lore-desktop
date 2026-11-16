// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Per-repository temp directory main owns and confines fileWrite.output to.
// In its own module so loreInvokePolicy can confine paths here without
// importing fs.ts (electron, watcher, uasset worker).

import { mkdirSync, rmdirSync } from "fs";
import os from "os";
import path from "path";

let tmpFilesDir: string | null = null;

export function createTmpFilesDir(repositoryPath: string): string {
  const repoName = path.basename(repositoryPath);
  tmpFilesDir = path.join(os.tmpdir(), `lore-desktop-${repoName}`);
  mkdirSync(tmpFilesDir, { recursive: true });
  return tmpFilesDir;
}

// "" while no repository is loaded: no directory to write into; callers treat as refusal.
export function getTmpFilesDir(): string {
  return tmpFilesDir ?? "";
}

// Forgets the directory even on remove failure, so unloaded repos leave no temp root.
export function removeTmpFilesDir(): void {
  if (!tmpFilesDir) return;
  try {
    rmdirSync(tmpFilesDir);
  } catch {
    // Ignore errors during cleanup
  }
  tmpFilesDir = null;
}
