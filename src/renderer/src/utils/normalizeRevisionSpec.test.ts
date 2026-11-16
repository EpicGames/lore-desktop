// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { normalizeRevisionSpec } from "./normalizeRevisionSpec";

describe("normalizeRevisionSpec", () => {
  it("appends @latest to a bare branch name", () => {
    expect(normalizeRevisionSpec("feature-work")).toBe("feature-work@latest");
  });

  it("leaves an already-qualified branch@latest spec unchanged", () => {
    expect(normalizeRevisionSpec("feature-work@latest")).toBe(
      "feature-work@latest"
    );
  });

  it("leaves a [branch]@<number> spec unchanged", () => {
    expect(normalizeRevisionSpec("feature-work@42")).toBe("feature-work@42");
  });

  it("leaves a full 64-character hash unchanged", () => {
    const hash = "a".repeat(64);
    expect(normalizeRevisionSpec(hash)).toBe(hash);
  });

  it("leaves empty input unchanged", () => {
    expect(normalizeRevisionSpec("")).toBe("");
  });

  it("trims whitespace before checking", () => {
    expect(normalizeRevisionSpec("  feature-work  ")).toBe(
      "feature-work@latest"
    );
  });

  it("treats a short hash-like string as a branch name, not a hash", () => {
    // Lore refuses short hashes since 0.10.0 — a 40-char string isn't a
    // valid revision on its own and still needs a branch-style qualifier.
    expect(normalizeRevisionSpec("a".repeat(40))).toBe(
      `${"a".repeat(40)}@latest`
    );
  });
});
