// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { repositoryStatusKey } from "./repositoryStatusKey";

import type { LoreRepositoryStatusArgs } from "@lore-vcs/sdk/types/args";

describe("repositoryStatusKey", () => {
  it("is independent of object property order for identical flags", () => {
    const a = repositoryStatusKey("/repo", {
      staged: true,
      scan: false,
    } as LoreRepositoryStatusArgs);
    const b = repositoryStatusKey("/repo", {
      scan: false,
      staged: true,
    } as LoreRepositoryStatusArgs);

    expect(a).toBe(b);
  });

  it("produces different keys for different flags", () => {
    const scanOn = repositoryStatusKey("/repo", {
      scan: true,
    } as LoreRepositoryStatusArgs);
    const scanOff = repositoryStatusKey("/repo", {
      scan: false,
    } as LoreRepositoryStatusArgs);

    expect(scanOn).not.toBe(scanOff);
  });

  it("produces different keys for different repositories", () => {
    const repoA = repositoryStatusKey("/repo-a", {
      count: true,
    } as LoreRepositoryStatusArgs);
    const repoB = repositoryStatusKey("/repo-b", {
      count: true,
    } as LoreRepositoryStatusArgs);

    expect(repoA).not.toBe(repoB);
  });

  it("distinguishes folder-scoped scans from full-repo scans", () => {
    const fullScan = repositoryStatusKey("/repo", {
      staged: true,
      scan: true,
    } as LoreRepositoryStatusArgs);
    const scopedScan = repositoryStatusKey("/repo", {
      staged: true,
      scan: true,
      paths: ["/repo/sub"],
    } as LoreRepositoryStatusArgs);

    expect(fullScan).not.toBe(scopedScan);
  });

  it("is independent of the order of the scoped paths", () => {
    const forward = repositoryStatusKey("/repo", {
      staged: true,
      paths: ["a.txt", "b.txt", "c.txt"],
    } as LoreRepositoryStatusArgs);
    const reversed = repositoryStatusKey("/repo", {
      staged: true,
      paths: ["c.txt", "a.txt", "b.txt"],
    } as LoreRepositoryStatusArgs);

    expect(forward).toBe(reversed);
  });

  it("treats a repeated path as the same scope", () => {
    const once = repositoryStatusKey("/repo", {
      paths: ["a.txt", "b.txt"],
    } as LoreRepositoryStatusArgs);
    const twice = repositoryStatusKey("/repo", {
      paths: ["b.txt", "a.txt", "a.txt"],
    } as LoreRepositoryStatusArgs);

    expect(once).toBe(twice);
  });

  it("still distinguishes genuinely different path sets", () => {
    const setA = repositoryStatusKey("/repo", {
      paths: ["a.txt", "b.txt"],
    } as LoreRepositoryStatusArgs);
    const setB = repositoryStatusKey("/repo", {
      paths: ["a.txt", "c.txt"],
    } as LoreRepositoryStatusArgs);

    expect(setA).not.toBe(setB);
  });

  it("does not mutate the caller's paths array", () => {
    const paths = ["c.txt", "a.txt", "b.txt"];
    repositoryStatusKey("/repo", { paths } as LoreRepositoryStatusArgs);

    expect(paths).toEqual(["c.txt", "a.txt", "b.txt"]);
  });

  it("ignores undefined-valued flags so they don't fragment the key", () => {
    const withUndefined = repositoryStatusKey("/repo", {
      staged: true,
      paths: undefined,
    } as LoreRepositoryStatusArgs);
    const without = repositoryStatusKey("/repo", {
      staged: true,
    } as LoreRepositoryStatusArgs);

    expect(withUndefined).toBe(without);
  });
});
