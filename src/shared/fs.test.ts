// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { isRepositoryMetadataPath } from "./fs";

describe("isRepositoryMetadataPath", () => {
  it("matches the current marker at the repo root", () => {
    expect(isRepositoryMetadataPath(".lore")).toBe(true);
  });

  it("matches the legacy marker at the repo root", () => {
    expect(isRepositoryMetadataPath(".urc")).toBe(true);
  });

  it("matches anything inside the marker folder", () => {
    expect(isRepositoryMetadataPath(".lore/view")).toBe(true);
    expect(isRepositoryMetadataPath(".lore/nested/deep.txt")).toBe(true);
  });

  it("does not match a same-named folder deeper in the tree", () => {
    expect(isRepositoryMetadataPath("Content/.lore")).toBe(false);
    expect(isRepositoryMetadataPath("Content/.lore/view")).toBe(false);
  });

  it("does not match an unrelated root-level entry", () => {
    expect(isRepositoryMetadataPath("Content")).toBe(false);
    expect(isRepositoryMetadataPath(".git")).toBe(false);
  });
});
