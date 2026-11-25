// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { needsCrlf } from "./needsCrlf";

import type { ConflictBlock } from "@shared/conflicts";

function block(lines: Partial<ConflictBlock>): ConflictBlock {
  return {
    blockIndex: 0,
    oursLines: [],
    theirsLines: [],
    baseLines: [],
    contextBefore: [],
    contextAfter: [],
    ...lines,
  };
}

const crlfBlock = block({ oursLines: ["ours\r"], theirsLines: ["theirs\r"] });

describe("needsCrlf", () => {
  it("is true when the content has no CRLF but the blocks do", () => {
    expect(needsCrlf("\n", [crlfBlock])).toBe(true);
  });

  it("is false when the content already has CRLF, leaving Monaco's choice", () => {
    expect(needsCrlf("a\r\n\nb\r\n", [crlfBlock])).toBe(false);
  });

  it("is false for LF blocks", () => {
    expect(
      needsCrlf("\n", [block({ oursLines: ["ours"], contextAfter: [""] })])
    ).toBe(false);
  });
});
