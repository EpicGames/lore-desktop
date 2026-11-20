// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterAll, describe, expect, it } from "vitest";

import { resolveRepositoryContentPath } from "./repositoryMetadataPath";

const root = mkdtempSync(path.join(os.tmpdir(), "metadata-path-"));
mkdirSync(path.join(root, ".lore"));
writeFileSync(path.join(root, ".lore", "config"), "secret");
mkdirSync(path.join(root, "src"));
writeFileSync(path.join(root, "src", "a.txt"), "a");
symlinkSync(path.join(root, ".lore"), path.join(root, "src", "meta-link"));
symlinkSync(
  path.join("..", ".lore", "missing"),
  path.join(root, "src", "dangling-meta-link")
);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("resolveRepositoryContentPath", () => {
  it("resolves ordinary content", async () => {
    expect(await resolveRepositoryContentPath(root, "src/a.txt")).toBe(
      path.join(root, "src", "a.txt")
    );
  });

  it.each([
    ".lore",
    ".lore/config",
    "src/../.lore/config",
    ".LORE/config",
    ".urc/state",
    ".git/config",
    "nested/.git/HEAD",
  ])("refuses metadata path %s", async (relative) => {
    await expect(
      resolveRepositoryContentPath(root, relative, { allowMissing: true })
    ).rejects.toThrow(/metadata|escapes/);
  });

  it("refuses an in-repository symlink into metadata", async () => {
    await expect(
      resolveRepositoryContentPath(root, "src/meta-link/config")
    ).rejects.toThrow("repository metadata");
  });

  it.each(["src/meta-link/newfile", "src/meta-link/new-dir/newfile"])(
    "refuses a missing path %s under a symlink into metadata",
    async (relative) => {
      await expect(
        resolveRepositoryContentPath(root, relative, { allowMissing: true })
      ).rejects.toThrow("repository metadata");
    }
  );

  it("refuses a dangling symlink whose target is in metadata", async () => {
    await expect(
      resolveRepositoryContentPath(root, "src/dangling-meta-link", {
        allowMissing: true,
      })
    ).rejects.toThrow("repository metadata");
  });

  it("allows a new file in ordinary content", async () => {
    expect(
      await resolveRepositoryContentPath(root, "src/new-dir/newfile", {
        allowMissing: true,
      })
    ).toBe(path.join(root, "src", "new-dir", "newfile"));
  });

  it("still refuses traversal out of the repository", async () => {
    await expect(
      resolveRepositoryContentPath(root, "../outside.txt", {
        allowMissing: true,
      })
    ).rejects.toThrow();
  });
});
