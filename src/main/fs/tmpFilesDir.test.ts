// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, statSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, describe, expect, it } from "vitest";

import {
  createTmpFilesDir,
  getTmpFilesDir,
  removeTmpFilesDir,
} from "./tmpFilesDir";

afterEach(() => {
  removeTmpFilesDir();
});

describe("tmpFilesDir", () => {
  it("is empty while no repository is loaded", () => {
    expect(getTmpFilesDir()).toBe("");
  });

  it("creates a private directory under the OS temp dir", () => {
    const dir = createTmpFilesDir("/repos/game");

    expect(path.dirname(dir)).toBe(path.resolve(os.tmpdir()));
    expect(path.basename(dir)).toMatch(/^lore-desktop-game-/);
    expect(getTmpFilesDir()).toBe(dir);
    if (process.platform !== "win32") {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
    }
  });

  it("gives two repositories with the same folder name different roots", () => {
    const first = createTmpFilesDir("/team-a/game");
    removeTmpFilesDir();
    const second = createTmpFilesDir("/team-b/game");

    expect(second).not.toBe(first);
  });

  it("starts a new root on every load and removes the previous one", () => {
    const first = createTmpFilesDir("/repos/game");
    const second = createTmpFilesDir("/repos/game");

    expect(second).not.toBe(first);
    expect(existsSync(first)).toBe(false);
  });

  it("removes a root that still holds files", () => {
    const dir = createTmpFilesDir("/repos/game");
    writeFileSync(path.join(dir, "left-over.txt"), "x");

    removeTmpFilesDir();

    expect(existsSync(dir)).toBe(false);
    expect(getTmpFilesDir()).toBe("");
  });

  it("keeps an odd repository name out of the directory name", () => {
    const dir = createTmpFilesDir("/repos/we ird$name");

    expect(path.basename(dir)).toMatch(/^lore-desktop-we_ird_name-/);
  });
});
