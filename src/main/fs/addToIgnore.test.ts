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

import {
  appendIgnorePattern,
  buildIgnorePattern,
  resolveIgnoreFileName,
  writeIgnorePattern,
} from "./addToIgnore";

describe("buildIgnorePattern", () => {
  it("anchors a file path with a leading slash", () => {
    expect(buildIgnorePattern("src/a/foo.ts", false)).toBe("/src/a/foo.ts");
  });

  it("anchors a folder path and adds a trailing slash", () => {
    expect(buildIgnorePattern("src/assets", true)).toBe("/src/assets/");
  });

  it("normalizes Windows backslashes to forward slashes", () => {
    expect(buildIgnorePattern("src\\a\\foo.ts", false, true)).toBe(
      "/src/a/foo.ts"
    );
  });

  it("rejects a backslash on POSIX, where it is a legal filename char", () => {
    expect(() => buildIgnorePattern("src/we\\ird.ts", false, false)).toThrow(
      /cannot contain a backslash/
    );
  });

  it("escapes glob metacharacters so the literal name is matched", () => {
    expect(buildIgnorePattern("src/data[1].json", false)).toBe(
      "/src/data\\[1\\].json"
    );
    expect(buildIgnorePattern("src/a*b?c.txt", false)).toBe(
      "/src/a\\*b\\?c.txt"
    );
  });

  it("escapes a trailing space, which gitignore would otherwise strip", () => {
    expect(buildIgnorePattern("src/foo ", false)).toBe("/src/foo\\ ");
  });

  it("escapes a directory name's trailing space before the slash", () => {
    expect(buildIgnorePattern("src/assets ", true)).toBe("/src/assets\\ /");
  });

  it("strips pre-existing leading/trailing slashes before anchoring", () => {
    expect(buildIgnorePattern("/src/assets/", true)).toBe("/src/assets/");
  });

  it("rejects a path containing a newline", () => {
    expect(() => buildIgnorePattern("evil\n/src", false)).toThrow(
      /cannot contain a newline/
    );
  });

  it("rejects a path containing a carriage return", () => {
    expect(() => buildIgnorePattern("evil\r/src", true)).toThrow(
      /cannot contain a newline/
    );
  });
});

describe("resolveIgnoreFileName", () => {
  it("prefers .loreignore when both files exist", () => {
    expect(resolveIgnoreFileName(true, true)).toBe(".loreignore");
  });

  it("uses .urcignore when only it exists", () => {
    expect(resolveIgnoreFileName(false, true)).toBe(".urcignore");
  });

  it("uses .loreignore when only it exists", () => {
    expect(resolveIgnoreFileName(true, false)).toBe(".loreignore");
  });

  it("creates .loreignore when neither exists", () => {
    expect(resolveIgnoreFileName(false, false)).toBe(".loreignore");
  });
});

describe("appendIgnorePattern", () => {
  it("creates content with a trailing newline when the file is absent", () => {
    expect(appendIgnorePattern(null, "/foo")).toBe("/foo\n");
  });

  it("appends a separating newline when the file lacks a trailing one", () => {
    expect(appendIgnorePattern("node_modules", "/foo")).toBe(
      "node_modules\n/foo\n"
    );
  });

  it("appends cleanly when the file already ends with a newline", () => {
    expect(appendIgnorePattern("node_modules\n", "/foo")).toBe(
      "node_modules\n/foo\n"
    );
  });

  it("returns null (no change) when the pattern is already present", () => {
    expect(appendIgnorePattern("node_modules\n/foo\n", "/foo")).toBeNull();
  });

  it("detects an existing pattern despite surrounding whitespace", () => {
    expect(appendIgnorePattern("node_modules\n  /foo  \n", "/foo")).toBeNull();
  });
});

describe("writeIgnorePattern (real fs)", () => {
  let repoDir: string;

  beforeEach(async () => {
    repoDir = await mkdtemp(join(tmpdir(), "add-to-ignore-"));
  });

  afterEach(async () => {
    await rm(repoDir, { recursive: true, force: true });
  });

  const read = (name: string) => readFile(join(repoDir, name), "utf-8");

  it("creates .loreignore when neither ignore file exists", async () => {
    const written = await writeIgnorePattern(repoDir, "src/foo.ts", false);

    expect(written).toBe(".loreignore");
    expect(await read(".loreignore")).toBe("/src/foo.ts\n");
  });

  it("appends a directory pattern with a trailing slash", async () => {
    await writeIgnorePattern(repoDir, "src/assets", true);

    expect(await read(".loreignore")).toBe("/src/assets/\n");
  });

  it("appends to .urcignore (and not .loreignore) when only .urcignore exists", async () => {
    await writeFile(join(repoDir, ".urcignore"), "node_modules\n");

    const written = await writeIgnorePattern(repoDir, "src/foo.ts", false);

    expect(written).toBe(".urcignore");
    expect(await read(".urcignore")).toBe("node_modules\n/src/foo.ts\n");
    await expect(read(".loreignore")).rejects.toThrow();
  });

  it("prefers .loreignore when both files exist", async () => {
    await writeFile(join(repoDir, ".loreignore"), "node_modules\n");
    await writeFile(join(repoDir, ".urcignore"), "node_modules\n");

    const written = await writeIgnorePattern(repoDir, "src/foo.ts", false);

    expect(written).toBe(".loreignore");
    expect(await read(".loreignore")).toBe("node_modules\n/src/foo.ts\n");
    // .urcignore untouched
    expect(await read(".urcignore")).toBe("node_modules\n");
  });

  it("rejects a newline-bearing path without writing anything", async () => {
    await expect(
      writeIgnorePattern(repoDir, "evil\n/src", false)
    ).rejects.toThrow(/cannot contain a newline/);

    await expect(read(".loreignore")).rejects.toThrow();
  });

  it("throws instead of truncating when the ignore file cannot be read", async () => {
    // A directory named .loreignore reproduces a non-ENOENT read failure
    // (EISDIR) without depending on chmod semantics.
    await mkdir(join(repoDir, ".loreignore"));

    await expect(
      writeIgnorePattern(repoDir, "src/foo.ts", false)
    ).rejects.toThrow();
  });

  it("appends to an existing file that has no trailing newline", async () => {
    await writeFile(join(repoDir, ".loreignore"), "node_modules");

    await writeIgnorePattern(repoDir, "src/foo.ts", false);

    expect(await read(".loreignore")).toBe("node_modules\n/src/foo.ts\n");
  });

  // Creating symlinks on Windows needs Developer Mode or elevation.
  describe.skipIf(process.platform === "win32")("symlinked ignore file", () => {
    let outsideDir: string;

    beforeEach(async () => {
      outsideDir = await mkdtemp(join(tmpdir(), "add-to-ignore-outside-"));
    });

    afterEach(async () => {
      await rm(outsideDir, { recursive: true, force: true });
    });

    it("refuses a .loreignore symlink to a file outside the repo", async () => {
      const outsideFile = join(outsideDir, ".bashrc");
      await writeFile(outsideFile, "export PATH\n");
      await symlink(outsideFile, join(repoDir, ".loreignore"));

      await expect(
        writeIgnorePattern(repoDir, "src/foo.ts", false)
      ).rejects.toThrow(/symlink/);

      expect(await readFile(outsideFile, "utf-8")).toBe("export PATH\n");
    });

    it("refuses a dangling .loreignore symlink without creating its target", async () => {
      const outsideFile = join(outsideDir, "created-by-attacker");
      await symlink(outsideFile, join(repoDir, ".loreignore"));

      await expect(
        writeIgnorePattern(repoDir, "src/foo.ts", false)
      ).rejects.toThrow(/symlink/);

      await expect(stat(outsideFile)).rejects.toMatchObject({
        code: "ENOENT",
      });
    });

    it("refuses a linked .loreignore instead of falling back to .urcignore", async () => {
      await writeFile(join(repoDir, ".urcignore"), "node_modules\n");
      await symlink(join(outsideDir, "x"), join(repoDir, ".loreignore"));

      await expect(
        writeIgnorePattern(repoDir, "src/foo.ts", false)
      ).rejects.toThrow(/symlink/);

      expect(await read(".urcignore")).toBe("node_modules\n");
    });

    it("refuses a .urcignore symlink when it is the only ignore file", async () => {
      const outsideFile = join(outsideDir, "target");
      await writeFile(outsideFile, "");
      await symlink(outsideFile, join(repoDir, ".urcignore"));

      await expect(
        writeIgnorePattern(repoDir, "src/foo.ts", false)
      ).rejects.toThrow(/symlink/);

      expect(await readFile(outsideFile, "utf-8")).toBe("");
    });
  });

  it("is a no-op when the pattern is already present", async () => {
    await writeFile(join(repoDir, ".loreignore"), "/src/foo.ts\n");

    const written = await writeIgnorePattern(repoDir, "src/foo.ts", false);

    expect(written).toBeNull();
    expect(await read(".loreignore")).toBe("/src/foo.ts\n");
  });
});
