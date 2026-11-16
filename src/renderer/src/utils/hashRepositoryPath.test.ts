// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "./hashRepositoryPath";

describe("hashRepositoryPath", () => {
  it("is deterministic for the same input", () => {
    expect(hashRepositoryPath("/Users/me/repos/foo")).toBe(
      hashRepositoryPath("/Users/me/repos/foo")
    );
  });

  it("returns a 16-character hex string", () => {
    const samples = [
      "",
      "/",
      "/Users/me/repos/foo",
      "C:\\Users\\Me\\repos\\foo",
      "/path with spaces/répo-名前",
      "x".repeat(2048),
    ];
    for (const s of samples) {
      const h = hashRepositoryPath(s);
      expect(h).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it("returns different hashes for different paths", () => {
    const cases: Array<[string, string]> = [
      ["/Users/me/repos/foo", "/Users/me/repos/bar"],
      ["/Users/me/repos/foo", "/users/me/repos/foo"],
      ["/Users/me/repos/foo", "/Users/me/repos/foo/"],
      ["C:\\Users\\Me\\foo", "C:/Users/Me/foo"],
      ["", "/"],
    ];
    for (const [a, b] of cases) {
      expect(hashRepositoryPath(a)).not.toBe(hashRepositoryPath(b));
    }
  });

  it("has no collisions across a realistic corpus", () => {
    const paths: string[] = [];
    const orgs = ["epic", "personal", "team-a", "team-b", "shared"];
    const repos = [
      "frontend",
      "backend",
      "infra",
      "docs",
      "tools",
      "urc-visual-client",
      "urc-server",
      "qa-sandbox-ci",
      "lore-core",
      "lore-sdk",
    ];
    const roots = ["/Users/me", "/home/me", "C:\\Users\\me", "/tmp"];
    for (const root of roots) {
      for (const org of orgs) {
        for (const repo of repos) {
          paths.push(`${root}/${org}/${repo}`);
          paths.push(`${root}/${org}/${repo}-v2`);
        }
      }
    }
    const hashes = new Set(paths.map(hashRepositoryPath));
    expect(hashes.size).toBe(paths.length);
  });
});
