// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { displayPath } from "./displayPath";

describe("displayPath", () => {
  it.each([
    ["/a\nb", "/a\\u{000A}b"],
    ["/a\u0000b", "/a\\u{0000}b"],
    ["/a\u001Bb", "/a\\u{001B}b"],
    ["/a\u007Fb", "/a\\u{007F}b"],
    ["/a\u0085b", "/a\\u{0085}b"],
    ["/a\u200Eb\u200F", "/a\\u{200E}b\\u{200F}"],
    ["/\u202Aa\u202Eb", "/\\u{202A}a\\u{202E}b"],
    ["/\u2066a\u2069", "/\\u{2066}a\\u{2069}"],
  ])("escapes %j", (raw, shown) => {
    expect(displayPath(raw)).toBe(shown);
  });

  it("leaves ordinary and non-Latin names alone", () => {
    expect(displayPath("/Users/me/repos/ゲーム é")).toBe(
      "/Users/me/repos/ゲーム é"
    );
  });

  it.each([
    [42, "42"],
    [undefined, "undefined"],
  ])("describes the non-string %j", (value, shown) => {
    expect(displayPath(value)).toBe(shown);
  });
});
