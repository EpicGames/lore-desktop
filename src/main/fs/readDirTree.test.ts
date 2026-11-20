// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readDirTree } from "./readDirTree";

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rdt-"));

  // A plain subfolder with one file, for baseline recursion coverage.
  mkdirSync(join(dir, "plain"));
  writeFileSync(join(dir, "plain", "a.txt"), "a");

  // A nested repository: its own .lore directory bounds it.
  mkdirSync(join(dir, "nested"));
  mkdirSync(join(dir, "nested", ".lore"));
  writeFileSync(join(dir, "nested", "secret.txt"), "should not be read");

  // Legacy marker name, same treatment.
  mkdirSync(join(dir, "nested-legacy"));
  mkdirSync(join(dir, "nested-legacy", ".urc"));

  // A top-level file, to check sort order against the nested-repo folders.
  writeFileSync(join(dir, "z-file.txt"), "z");

  // The repo's own metadata folder: must never appear as a row.
  mkdirSync(join(dir, ".lore"));
  writeFileSync(join(dir, ".lore", "view"), "/Engine");

  // Git metadata at the root and below an ordinary folder.
  mkdirSync(join(dir, ".git"));
  writeFileSync(join(dir, ".git", "HEAD"), "ref: refs/heads/main");
  mkdirSync(join(dir, "with-git"));
  mkdirSync(join(dir, "with-git", ".git"));
  writeFileSync(join(dir, "with-git", "b.txt"), "b");

  // A directory symlink into the repo's own metadata.
  symlinkSync(join(dir, ".lore"), join(dir, "meta-link"), "dir");

  // A directory symlink into the nested repository: the boundary has to
  // hold on this path too, not just for a physical directory entry.
  symlinkSync(join(dir, "nested"), join(dir, "nested-link"), "dir");
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("readDirTree", () => {
  it("recurses into an ordinary directory as before", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const plain = nodes.find((n) => n.name === "plain");

    expect(plain?.type).toBe("directory");
    expect(plain?.isNestedRepository).toBeUndefined();
    expect(plain?.children?.map((c) => c.name)).toEqual(["a.txt"]);
  });

  it("marks a directory containing .lore as a nested repository and does not recurse into it", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const nested = nodes.find((n) => n.name === "nested");

    expect(nested?.type).toBe("directory");
    expect(nested?.isNestedRepository).toBe(true);
    expect(nested?.children).toBeUndefined();
  });

  it("recognizes the legacy .urc marker the same way", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const nested = nodes.find((n) => n.name === "nested-legacy");

    expect(nested?.isNestedRepository).toBe(true);
    expect(nested?.children).toBeUndefined();
  });

  it("still detects a nested repository at depth 0, where nothing recurses anyway", async () => {
    const nodes = await readDirTree(dir, 0, dir);
    const nested = nodes.find((n) => n.name === "nested");

    // The marker isn't just "recursion didn't happen" - it's set
    // independently of maxDepth, since the clone dialog's listing (depth 0)
    // needs it as much as a fully expanded tree does.
    expect(nested?.isNestedRepository).toBe(true);
  });

  it("marks a directory symlink into a nested repository as nested and does not recurse into it", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const link = nodes.find((n) => n.name === "nested-link");

    expect(link?.type).toBe("symlink");
    expect(link?.symlinkTargetType).toBe("directory");
    expect(link?.isNestedRepository).toBe(true);
    expect(link?.children).toBeUndefined();
  });

  it("sorts nested-repository folders with other folders, not with files", async () => {
    const nodes = await readDirTree(dir, 1, dir);
    const names = nodes.map((n) => n.name);

    const lastFolderIndex = Math.max(
      names.indexOf("plain"),
      names.indexOf("nested"),
      names.indexOf("nested-legacy")
    );
    const fileIndex = names.indexOf("z-file.txt");

    expect(lastFolderIndex).toBeLessThan(fileIndex);
  });

  it("never lists the repo's own .lore metadata folder at the root", async () => {
    const nodes = await readDirTree(dir, 2, dir);

    expect(nodes.find((n) => n.name === ".lore")).toBeUndefined();
  });

  it("does not recurse into .lore to find it either", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const names = nodes.flatMap((n) => [n.name, ...(n.children ?? [])]);

    expect(names).not.toContain(".lore");
  });

  it("never lists .git at the root or below an ordinary folder", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const withGit = nodes.find((n) => n.name === "with-git");

    expect(nodes.find((n) => n.name === ".git")).toBeUndefined();
    expect(withGit?.children?.map((c) => c.name)).toEqual(["b.txt"]);
  });

  it("never lists metadata when the listing starts below the root", async () => {
    const nested = await readDirTree(join(dir, "nested"), 2, dir);
    const withGit = await readDirTree(join(dir, "with-git"), 2, dir);

    expect(nested.map((n) => n.name)).toEqual(["secret.txt"]);
    expect(withGit.map((n) => n.name)).toEqual(["b.txt"]);
  });

  it("does not expose or recurse into a symlink to metadata", async () => {
    const nodes = await readDirTree(dir, 2, dir);
    const link = nodes.find((n) => n.name === "meta-link");

    expect(link?.symlinkTargetType).toBe("other");
    expect(link?.symlinkTarget).toBeUndefined();
    expect(link?.children).toBeUndefined();
  });
});
