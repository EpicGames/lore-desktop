// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { saveRepositoryFile } from "./saveRepositoryFile";

describe("saveRepositoryFile", () => {
  let repoDir: string;
  let outsideDir: string;

  beforeEach(async () => {
    repoDir = await mkdtemp(join(tmpdir(), "save-repo-file-"));
    outsideDir = await mkdtemp(join(tmpdir(), "save-repo-file-outside-"));
  });

  afterEach(async () => {
    await rm(repoDir, { recursive: true, force: true });
    await rm(outsideDir, { recursive: true, force: true });
  });

  it("creates a missing file and returns the byte count", async () => {
    const written = await saveRepositoryFile(repoDir, "notes.md", "héllo");

    expect(written).toBe(Buffer.byteLength("héllo"));
    expect(await readFile(join(repoDir, "notes.md"), "utf-8")).toBe("héllo");
  });

  it("replaces the whole content of an existing file", async () => {
    await writeFile(join(repoDir, "notes.md"), "a much longer original");

    await saveRepositoryFile(repoDir, "notes.md", "short");

    expect(await readFile(join(repoDir, "notes.md"), "utf-8")).toBe("short");
  });

  it("rejects a path that escapes the repository", async () => {
    await expect(
      saveRepositoryFile(repoDir, "../escape.md", "x")
    ).rejects.toThrow(/escapes directory/);
  });

  it("refuses to write to a directory", async () => {
    await mkdir(join(repoDir, "folder"));

    await expect(saveRepositoryFile(repoDir, "folder", "x")).rejects.toThrow(
      /not a regular file/
    );
  });

  // Creating symlinks on Windows needs Developer Mode or elevation.
  describe.skipIf(process.platform === "win32")("symlinked target", () => {
    it("refuses a dangling symlink without creating its target", async () => {
      const outsideFile = join(outsideDir, "created-by-attacker");
      await symlink(outsideFile, join(repoDir, "notes.md"));

      await expect(
        saveRepositoryFile(repoDir, "notes.md", "payload")
      ).rejects.toThrow(/symlink/);

      await expect(stat(outsideFile)).rejects.toMatchObject({
        code: "ENOENT",
      });
    });

    it("refuses a symlink to an existing file outside the repository", async () => {
      const outsideFile = join(outsideDir, "target.txt");
      await writeFile(outsideFile, "original");
      await symlink(outsideFile, join(repoDir, "notes.md"));

      await expect(
        saveRepositoryFile(repoDir, "notes.md", "payload")
      ).rejects.toThrow();

      expect(await readFile(outsideFile, "utf-8")).toBe("original");
    });

    it("refuses a symlink to a file inside the repository", async () => {
      await writeFile(join(repoDir, "real.md"), "original");
      await symlink(join(repoDir, "real.md"), join(repoDir, "notes.md"));

      await expect(
        saveRepositoryFile(repoDir, "notes.md", "payload")
      ).rejects.toThrow(/symlink/);

      expect(await readFile(join(repoDir, "real.md"), "utf-8")).toBe(
        "original"
      );
    });
  });
});
