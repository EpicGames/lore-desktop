// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { validateBranchName } from "./branchNameValidation";

const INVALID = "branches.dialog.error.invalidCharacters";
const SLASH = "branches.dialog.error.invalidSlash";
const UNSUPPORTED = "branches.dialog.error.unsupportedCharacters";

describe("validateBranchName", () => {
  it("accepts empty input", () => {
    expect(validateBranchName("")).toBeNull();
  });

  it("accepts alphanumerics and allowed punctuation", () => {
    expect(validateBranchName("feature-UCS_24371.v2")).toBeNull();
    expect(validateBranchName("fix(branch)[1]{2}+3")).toBeNull();
  });

  it("accepts non-Latin scripts", () => {
    expect(validateBranchName("ветка")).toBeNull();
    expect(validateBranchName("κλάδος")).toBeNull();
    expect(validateBranchName("café")).toBeNull();
    expect(validateBranchName("分支")).toBeNull();
  });

  it.each([..."<>,?;:\"'\\|=*&^%$#@!~`".split(""), " ", "\t", "\n", "\r"])(
    "rejects blocked character %j",
    (char) => {
      expect(validateBranchName(`a${char}b`)).toBe(INVALID);
    }
  );

  it.each(["user/fix", "user/task-1/sub", "a/b"])(
    "accepts interior slash in %j",
    (name) => {
      expect(validateBranchName(name)).toBeNull();
    }
  );

  it.each(["/feature", "feature/", "/", "a//b"])(
    "rejects leading, trailing or doubled slash in %j",
    (name) => {
      expect(validateBranchName(name)).toBe(SLASH);
    }
  );

  it("rejects leading or trailing spaces", () => {
    expect(validateBranchName(" main")).toBe(INVALID);
    expect(validateBranchName("main ")).toBe(INVALID);
  });

  it.each([
    "😀",
    "👍🏽",
    "👨‍👩‍👧",
    "1️⃣",
    "♥",
    "▀",
    "‼",
    "©",
    "€",
    "\u200B",
    "\u034F",
    "—",
    "。",
    "¿",
    "①",
  ])("rejects emoji, symbols and invisible characters %j", (char) => {
    expect(validateBranchName(`branch${char}`)).toBe(UNSUPPORTED);
  });

  it("prefers the blocked-character error when both apply", () => {
    expect(validateBranchName("😀 branch")).toBe(INVALID);
  });
});
