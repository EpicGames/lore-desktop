// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { collectOutOfViewAncestorDirectories } from "./collectOutOfViewAncestorDirectories";

describe("collectOutOfViewAncestorDirectories", () => {
  it("returns nothing when there are no out-of-view paths", () => {
    expect(collectOutOfViewAncestorDirectories([])).toEqual([]);
  });

  it("only needs the root for a top-level path", () => {
    expect(collectOutOfViewAncestorDirectories(["Content"])).toEqual(["/"]);
  });

  it("collects every intermediate ancestor, not the path itself", () => {
    const result = collectOutOfViewAncestorDirectories(["src/legacy/old.ts"]);

    expect(result).toEqual(["/", "/src", "/src/legacy"]);
  });

  it("dedupes shared ancestors across multiple paths", () => {
    const result = collectOutOfViewAncestorDirectories([
      "src/legacy/old.ts",
      "src/legacy/other.ts",
      "src/index.ts",
    ]);

    expect(result).toEqual(["/", "/src", "/src/legacy"]);
  });

  it("treats a folder exclusion the same as a file one — only its parent is needed", () => {
    const result = collectOutOfViewAncestorDirectories(["vendor/plugin-repo"]);

    expect(result).toEqual(["/", "/vendor"]);
  });
});
