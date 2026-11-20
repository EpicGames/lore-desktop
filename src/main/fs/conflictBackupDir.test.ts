// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  CONFLICT_BACKUPS_DIR,
  createConflictBackupDir,
  forgetConflictBackupDir,
  getConflictBackupDir,
} from "./conflictBackupDir";
import {
  createTmpFilesDir,
  getTmpFilesDir,
  removeTmpFilesDir,
} from "./tmpFilesDir";

const isPosix = process.platform !== "win32";

let userData: string;
let repoRoot: string;

beforeEach(() => {
  userData = mkdtempSync(path.join(os.tmpdir(), "conflict-backup-userdata-"));
  repoRoot = mkdtempSync(path.join(os.tmpdir(), "conflict-backup-repos-"));
});

afterEach(() => {
  forgetConflictBackupDir();
  removeTmpFilesDir();
  rmSync(userData, { recursive: true, force: true });
  rmSync(repoRoot, { recursive: true, force: true });
});

function makeRepo(...segments: string[]): string {
  const dir = path.join(repoRoot, ...segments);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe("conflictBackupDir", () => {
  it("is empty while no repository is loaded", () => {
    expect(getConflictBackupDir()).toBe("");
  });

  it("creates a private per-repository directory under userData", () => {
    const dir = createConflictBackupDir(userData, makeRepo("game"));

    expect(path.dirname(dir)).toBe(path.join(userData, CONFLICT_BACKUPS_DIR));
    expect(path.basename(dir)).toMatch(/^[0-9a-f]{64}$/);
    expect(getConflictBackupDir()).toBe(dir);
    if (isPosix) {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(path.dirname(dir)).mode & 0o777).toBe(0o700);
    }
  });

  it("gives two repositories with the same folder name different directories", () => {
    const first = createConflictBackupDir(userData, makeRepo("team-a", "game"));
    const second = createConflictBackupDir(
      userData,
      makeRepo("team-b", "game")
    );

    expect(second).not.toBe(first);
  });

  it("keeps a backup across a temp-root teardown and a new load", () => {
    const repo = makeRepo("game");
    const firstTmp = createTmpFilesDir(repo);
    const firstBackupDir = createConflictBackupDir(userData, repo);
    writeFileSync(path.join(firstBackupDir, "a.txt"), "<<<<<<< ours");

    removeTmpFilesDir();
    forgetConflictBackupDir();
    const secondTmp = createTmpFilesDir(repo);
    const secondBackupDir = createConflictBackupDir(userData, repo);

    expect(getTmpFilesDir()).toBe(secondTmp);
    expect(secondTmp).not.toBe(firstTmp);
    expect(existsSync(firstTmp)).toBe(false);
    expect(secondBackupDir).toBe(firstBackupDir);
    expect(readFileSync(path.join(secondBackupDir, "a.txt"), "utf-8")).toBe(
      "<<<<<<< ours"
    );
  });

  it.runIf(isPosix)(
    "finds the same directory through a symlinked repository path",
    () => {
      const repo = makeRepo("game");
      const link = path.join(repoRoot, "game-link");
      symlinkSync(repo, link, "dir");

      expect(createConflictBackupDir(userData, link)).toBe(
        createConflictBackupDir(userData, repo)
      );
    }
  );

  it.runIf(isPosix)("refuses a symlinked backups root", () => {
    const elsewhere = makeRepo("elsewhere");
    symlinkSync(elsewhere, path.join(userData, CONFLICT_BACKUPS_DIR), "dir");

    expect(() => createConflictBackupDir(userData, makeRepo("game"))).toThrow(
      /not a plain directory/
    );
    expect(getConflictBackupDir()).toBe("");
  });

  it.runIf(isPosix)("refuses a symlinked per-repository directory", () => {
    const repo = makeRepo("game");
    const dir = createConflictBackupDir(userData, repo);
    rmSync(dir, { recursive: true });
    symlinkSync(makeRepo("elsewhere"), dir, "dir");

    expect(() => createConflictBackupDir(userData, repo)).toThrow(
      /not a plain directory/
    );
    expect(getConflictBackupDir()).toBe("");
  });

  it("refuses a file in place of the backups root", () => {
    writeFileSync(path.join(userData, CONFLICT_BACKUPS_DIR), "x");

    expect(() => createConflictBackupDir(userData, makeRepo("game"))).toThrow(
      /not a plain directory/
    );
  });

  it.runIf(isPosix)("tightens an existing directory to 0700", () => {
    const repo = makeRepo("game");
    const dir = createConflictBackupDir(userData, repo);
    chmodSync(dir, 0o755);

    createConflictBackupDir(userData, repo);

    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });
});
