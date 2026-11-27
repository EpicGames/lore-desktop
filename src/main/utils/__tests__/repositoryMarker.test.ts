// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hasRepositoryMarker } from "../repositoryMarker";

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "repository-marker-"));
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("hasRepositoryMarker", () => {
  it("accepts the current .lore folder", () => {
    mkdirSync(path.join(repo, ".lore"));
    expect(hasRepositoryMarker(repo)).toBe(true);
  });

  it("accepts the legacy .urc folder", () => {
    mkdirSync(path.join(repo, ".urc"));
    expect(hasRepositoryMarker(repo)).toBe(true);
  });

  it("rejects a folder whose metadata was deleted", () => {
    mkdirSync(path.join(repo, ".lore"));
    rmSync(path.join(repo, ".lore"), { recursive: true });
    expect(hasRepositoryMarker(repo)).toBe(false);
  });

  it("rejects a regular file in place of the folder", () => {
    writeFileSync(path.join(repo, ".lore"), "");
    expect(hasRepositoryMarker(repo)).toBe(false);
  });

  it("accepts a symlink to a metadata folder", () => {
    mkdirSync(path.join(repo, "real-lore"));
    symlinkSync(path.join(repo, "real-lore"), path.join(repo, ".lore"));
    expect(hasRepositoryMarker(repo)).toBe(true);
  });

  it("returns false instead of throwing for a file path", () => {
    writeFileSync(path.join(repo, "file.txt"), "");
    expect(hasRepositoryMarker(path.join(repo, "file.txt"))).toBe(false);
  });

  it("still accepts the repo while one of two markers remains", () => {
    mkdirSync(path.join(repo, ".lore"));
    mkdirSync(path.join(repo, ".urc"));
    rmSync(path.join(repo, ".urc"), { recursive: true });
    expect(hasRepositoryMarker(repo)).toBe(true);
  });
});
