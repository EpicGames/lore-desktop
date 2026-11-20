// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { isSafePathSegment, localCloneFolderName } from "./pathSegment";

describe("isSafePathSegment", () => {
  it.each(["repo", ".hidden", "my repo", "rÉpo", "a.b"])("accepts %s", (s) => {
    expect(isSafePathSegment(s)).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["dot", "."],
    ["dot-dot", ".."],
    ["a slash", "a/b"],
    ["a backslash", "a\\b"],
    ["a NUL", "a\0b"],
    ["a control character", "a\u0007b"],
    ["a non-string", 1],
  ])("refuses %s", (_label, s) => {
    expect(isSafePathSegment(s)).toBe(false);
  });
});

describe("localCloneFolderName", () => {
  it.each([
    ["repo", "repo"],
    ["org/repo", "repo"],
    ["a/b/c", "c"],
  ])("clones %s into %s", (name, folder) => {
    expect(localCloneFolderName(name)).toBe(folder);
  });

  it.each([
    ["traversal", "../../.target/"],
    ["a trailing separator", "repo/"],
    ["an absolute name", "/etc/repo"],
    ["a mixed-separator name", "org\\..\\..\\repo"],
    ["an inner traversal", "org/../repo"],
    ["a doubled separator", "org//repo"],
    ["an empty name", ""],
    ["a non-string", undefined],
  ])("refuses %s", (_label, name) => {
    expect(localCloneFolderName(name)).toBeNull();
  });
});
