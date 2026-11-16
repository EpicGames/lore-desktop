// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The scaffolding CLI's writes. Split from the entry point so the overwrite
// refusal and the rollback are reachable from a test — index.ts calls main() at
// module scope and cannot be imported. Nothing here prompts or exits: a failure
// throws and the caller renders it.

import { mkdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface ScaffoldFile {
  readonly relPath: string;
  readonly contents: string;
}

// Non-recursive on the leaf so an existing targetDir fails EEXIST in the kernel:
// mkdir -p succeeds on a directory that is already there, which would make the
// refusal to overwrite advisory. The parent is created recursively because the
// --out-dir layout puts an @scope directory there that the user asked for.
export function createTargetDir(targetDir: string): void {
  mkdirSync(path.dirname(targetDir), { recursive: true });
  mkdirSync(targetDir);
}

// Undoes only the paths this run created, so content another local process put
// under targetDir after createTargetDir returned survives. Directories go
// shallowly and in reverse creation order: rmdirSync fails ENOTEMPTY on a
// directory still holding something, which is what keeps a foreign file and the
// directory around it alive. Every failure here is discarded — a best-effort
// cleanup must not displace the error the caller has to diagnose.
function rollback(createdFiles: string[], createdDirs: string[]): void {
  for (const file of createdFiles) {
    try {
      unlinkSync(file);
    } catch {
      // Best-effort.
    }
  }

  for (const dir of [...createdDirs].reverse()) {
    try {
      rmdirSync(dir);
    } catch {
      // Best-effort.
    }
  }
}

export function writeScaffold(
  targetDir: string,
  files: ScaffoldFile[]
): string[] {
  createTargetDir(targetDir);

  // The @scope parent is deliberately absent: the user asked for it via
  // --out-dir, and keeping it lets a corrected retry reuse it.
  const createdDirs = [targetDir];
  const createdFiles: string[] = [];

  try {
    const srcDir = path.join(targetDir, "src");
    mkdirSync(srcDir);
    createdDirs.push(srcDir);

    for (const file of files) {
      const absPath = path.join(targetDir, file.relPath);
      // Non-recursive for the same reason as createTargetDir: only a directory
      // this run created is reused, so anything already there fails EEXIST.
      const parentDir = path.dirname(absPath);
      if (!createdDirs.includes(parentDir)) {
        mkdirSync(parentDir);
        createdDirs.push(parentDir);
      }
      // "wx" so a pre-existing file is a hard error rather than a truncation.
      writeFileSync(absPath, file.contents, {
        encoding: "utf8",
        flag: "wx",
      });
      // Recorded only once the write succeeded. A path that failed EEXIST
      // belongs to whoever created it, and unlinking it would be the data loss
      // this rollback exists to avoid.
      createdFiles.push(absPath);
    }
  } catch (error) {
    rollback(createdFiles, createdDirs);
    throw error;
  }

  return files.map((file) => file.relPath).sort();
}
