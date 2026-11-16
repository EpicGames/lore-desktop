// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mapBlocksToLineRanges } from "./mapBlocksToLineRanges";

import type { ConflictBlock } from "@shared/conflicts";

describe("mapBlocksToLineRanges", () => {
  it("maps a single block to correct line ranges", () => {
    const blocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["param1 = param3;", "param2 = param1;"],
        theirsLines: ["param1 = param2;", "param3 = param1;"],
        baseLines: [],
        contextBefore: ["function sample() {"],
        contextAfter: ["}"],
      },
    ];

    const mineContent = [
      "function sample() {",
      "param1 = param3;",
      "param2 = param1;",
      "}",
    ].join("\n");

    const theirsContent = [
      "function sample() {",
      "param1 = param2;",
      "param3 = param1;",
      "}",
    ].join("\n");

    const result = mapBlocksToLineRanges(blocks, mineContent, theirsContent);
    expect(result).toHaveLength(1);
    expect(result[0].lineRange).toEqual({
      mineStartLine: 1,
      mineEndLine: 2,
      theirsStartLine: 1,
      theirsEndLine: 2,
    });
  });

  it("maps multiple blocks independently with advancing cursors", () => {
    const blocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["a = 1;"],
        theirsLines: ["a = 2;"],
        baseLines: [],
        contextBefore: [],
        contextAfter: [],
      },
      {
        blockIndex: 1,
        oursLines: ["b = 3;"],
        theirsLines: ["b = 4;"],
        baseLines: [],
        contextBefore: [],
        contextAfter: [],
      },
    ];

    const mineContent = ["header", "a = 1;", "middle", "b = 3;", "footer"].join(
      "\n"
    );
    const theirsContent = [
      "header",
      "a = 2;",
      "middle",
      "b = 4;",
      "footer",
    ].join("\n");

    const result = mapBlocksToLineRanges(blocks, mineContent, theirsContent);
    expect(result[0].lineRange).toEqual({
      mineStartLine: 1,
      mineEndLine: 1,
      theirsStartLine: 1,
      theirsEndLine: 1,
    });
    expect(result[1].lineRange).toEqual({
      mineStartLine: 3,
      mineEndLine: 3,
      theirsStartLine: 3,
      theirsEndLine: 3,
    });
  });

  it("returns null lineRange for unmappable block", () => {
    const blocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["does not exist"],
        theirsLines: ["also missing"],
        baseLines: [],
        contextBefore: [],
        contextAfter: [],
      },
    ];

    const result = mapBlocksToLineRanges(
      blocks,
      "line1\nline2",
      "line1\nline2"
    );
    expect(result[0].lineRange).toBeNull();
  });

  it("handles empty ours/theirs lines in a block", () => {
    const blocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: [],
        theirsLines: [],
        baseLines: [],
        contextBefore: [],
        contextAfter: [],
      },
    ];

    const result = mapBlocksToLineRanges(blocks, "content", "content");
    expect(result[0].lineRange).not.toBeNull();
  });
});
