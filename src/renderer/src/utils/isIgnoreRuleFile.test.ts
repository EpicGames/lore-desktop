// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { isIgnoreRuleFile } from "./isIgnoreRuleFile";

describe("isIgnoreRuleFile", () => {
  it("matches .loreignore at the repo root", () => {
    expect(isIgnoreRuleFile(".loreignore")).toBe(true);
  });

  it("matches .urcignore at the repo root", () => {
    expect(isIgnoreRuleFile(".urcignore")).toBe(true);
  });

  it("matches by basename in a nested directory", () => {
    expect(isIgnoreRuleFile("packages/lib/.loreignore")).toBe(true);
    expect(isIgnoreRuleFile("packages\\lib\\.urcignore")).toBe(true);
  });

  it("does not match an unrelated file", () => {
    expect(isIgnoreRuleFile("src/a.txt")).toBe(false);
  });

  it("does not match a file that merely contains the ignore name as a substring", () => {
    expect(isIgnoreRuleFile("not.loreignore.txt")).toBe(false);
  });
});
