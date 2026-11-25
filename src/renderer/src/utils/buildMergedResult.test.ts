// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BlockResolutionChoice } from "@shared/conflicts";

import { buildMergedResult } from "./buildMergedResult";

import type { ConflictBlock } from "@shared/conflicts";

describe("buildMergedResult", () => {
  const baseContent = ["header", "base line", "footer"].join("\n");

  const blocks: ConflictBlock[] = [
    {
      blockIndex: 0,
      oursLines: ["ours line"],
      theirsLines: ["theirs line"],
      baseLines: ["base line"],
      contextBefore: ["header"],
      contextAfter: ["footer"],
    },
  ];

  it("replaces block with ours content for ACCEPT_CURRENT", () => {
    const result = buildMergedResult({
      conflictBlocks: blocks,
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      baseContent,
    });

    expect(result.content).toBe(["header", "ours line", "footer"].join("\n"));
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 2 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("replaces block with theirs content for ACCEPT_INCOMING", () => {
    const result = buildMergedResult({
      conflictBlocks: blocks,
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_INCOMING },
      baseContent,
    });

    expect(result.content).toBe(["header", "theirs line", "footer"].join("\n"));
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 2 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("keeps base content for IGNORE", () => {
    const result = buildMergedResult({
      conflictBlocks: blocks,
      blockResolutions: { 0: BlockResolutionChoice.IGNORE },
      baseContent,
    });

    expect(result.content).toBe(["header", "base line", "footer"].join("\n"));
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 2 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("concatenates ours then theirs for ACCEPT_BOTH", () => {
    const result = buildMergedResult({
      conflictBlocks: blocks,
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_BOTH },
      baseContent,
    });

    expect(result.content).toBe(
      ["header", "ours line", "theirs line", "footer"].join("\n")
    );
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 3 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("keeps base content for unresolved blocks and marks as not fully resolved", () => {
    const result = buildMergedResult({
      conflictBlocks: blocks,
      blockResolutions: {},
      baseContent,
    });

    expect(result.content).toBe(baseContent);
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 2 },
    ]);
    expect(result.isFullyResolved).toBe(false);
  });

  it("handles mixed choices across multiple blocks", () => {
    const multiBase = ["header", "base A", "middle", "base B", "footer"].join(
      "\n"
    );

    const multiBlocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["ours A"],
        theirsLines: ["theirs A"],
        baseLines: ["base A"],
        contextBefore: ["header"],
        contextAfter: ["middle"],
      },
      {
        blockIndex: 1,
        oursLines: ["ours B"],
        theirsLines: ["theirs B"],
        baseLines: ["base B"],
        contextBefore: ["middle"],
        contextAfter: ["footer"],
      },
    ];

    const result = buildMergedResult({
      conflictBlocks: multiBlocks,
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_INCOMING,
      },
      baseContent: multiBase,
    });

    expect(result.content).toBe(
      ["header", "ours A", "middle", "theirs B", "footer"].join("\n")
    );
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 2 },
      { blockIndex: 1, startLine: 4, endLine: 4 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("returns base content when no conflict blocks exist", () => {
    const result = buildMergedResult({
      conflictBlocks: [],
      blockResolutions: {},
      baseContent: "clean file",
    });

    expect(result.content).toBe("clean file");
    expect(result.resultBlockRanges).toEqual([]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("handles diff3 format with empty ours section", () => {
    // Base file has the shared context lines between blocks
    const base = [
      "Playground repo",
      "",
      "To be used by the Lore team",
      "",
      "Test 1234",
    ].join("\n");

    // Actual parser output: ours has 4 lines (trailing empty before |||||||)
    const diff3Blocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: [
          "Playgrounddd repo",
          "",
          "To be used by the Lore team now",
          "",
        ],
        theirsLines: ["Hello!", "", "Playyyground repo"],
        baseLines: ["Playground repo"],
        contextBefore: [],
        contextAfter: [""],
      },
      {
        blockIndex: 1,
        oursLines: [],
        theirsLines: ["To be used by the Lore team later"],
        baseLines: ["To be used by the Lore team"],
        contextBefore: [""],
        contextAfter: ["", "Test 1234"],
      },
    ];

    // Accept current for block 0, accept incoming for block 1
    const result = buildMergedResult({
      conflictBlocks: diff3Blocks,
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_INCOMING,
      },
      baseContent: base,
    });

    expect(result.content).toBe(
      [
        "Playgrounddd repo",
        "",
        "To be used by the Lore team now",
        "",
        "",
        "To be used by the Lore team later",
        "",
        "Test 1234",
      ].join("\n")
    );
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 1, endLine: 4 },
      { blockIndex: 1, startLine: 6, endLine: 6 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("records zero-width range for empty accepted block", () => {
    const result = buildMergedResult({
      conflictBlocks: [
        {
          blockIndex: 0,
          oursLines: [],
          theirsLines: ["theirs line"],
          baseLines: ["base line"],
          contextBefore: ["header"],
          contextAfter: ["footer"],
        },
      ],
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      baseContent,
    });

    // Accepting empty ours → block region removed, but range still tracked
    expect(result.content).toBe(["header", "footer"].join("\n"));
    // Zero-width: endLine (1) < startLine (2) signals empty block at row 2
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 1 },
    ]);
    expect(result.isFullyResolved).toBe(true);
  });

  it("does not mark trailing non-conflict lines as part of a block", () => {
    // Reproduces: user's diff3 file where "Test 1234" was showing green
    const base = [
      "Playground repo",
      "",
      "To be used by the Lore team",
      "",
      "Test 1234",
    ].join("\n");

    // Actual parser output: ours has 4 lines (trailing empty before |||||||)
    const realBlocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: [
          "Playgrounddd repo",
          "",
          "To be used by the Lore team now",
          "",
        ],
        theirsLines: ["Hello!", "", "Playyyground repo"],
        baseLines: ["Playground repo"],
        contextBefore: [],
        contextAfter: [""],
      },
      {
        blockIndex: 1,
        oursLines: [],
        theirsLines: ["To be used by the Lore team later"],
        baseLines: ["To be used by the Lore team"],
        contextBefore: [""],
        contextAfter: ["", "Test 1234"],
      },
    ];

    const result = buildMergedResult({
      conflictBlocks: realBlocks,
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_INCOMING,
      },
      baseContent: base,
    });

    const lines = result.content.split("\n");

    // "Test 1234" must NOT be in any block range
    const testLine = lines.indexOf("Test 1234");
    expect(testLine).toBeGreaterThanOrEqual(0);
    const testLineNumber = testLine + 1; // 1-based

    for (const range of result.resultBlockRanges) {
      const inRange =
        range.endLine >= range.startLine
          ? testLineNumber >= range.startLine && testLineNumber <= range.endLine
          : testLineNumber === range.startLine;
      expect(inRange).toBe(false);
    }
  });

  it("preserves full context around conflict blocks", () => {
    // The result is built from contextBefore/After (from the conflict file),
    // so all non-conflicting lines are preserved regardless of base content.
    const result = buildMergedResult({
      conflictBlocks: [
        {
          blockIndex: 0,
          oursLines: ["const ours = 1;"],
          theirsLines: ["const theirs = 1;"],
          baseLines: ["const original = 1;"],
          contextBefore: [
            "import A;",
            "",
            "import B;",
            "",
            "function foo() {",
            "  return false;",
            "}",
            "",
          ],
          contextAfter: ["", "const after = 2;"],
        },
      ],
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      baseContent: "unused",
    });

    expect(result.content).toBe(
      [
        "import A;",
        "",
        "import B;",
        "",
        "function foo() {",
        "  return false;",
        "}",
        "",
        "const ours = 1;",
        "",
        "const after = 2;",
      ].join("\n")
    );
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 9, endLine: 9 },
    ]);
  });

  it("maps context lines to base when user added lines externally", () => {
    // Simulates: user duplicated a line in the context region before resolving.
    // The context now has an extra line compared to the base.
    const base = ["line A", "line B", "line C"].join("\n");

    const blocksWithExtraContext: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["ours"],
        theirsLines: ["theirs"],
        baseLines: ["line B"],
        // User duplicated "line A" in the file before resolving
        contextBefore: ["line A", "line A"],
        contextAfter: ["line C"],
      },
    ];

    const result = buildMergedResult({
      conflictBlocks: blocksWithExtraContext,
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      baseContent: base,
    });

    expect(result.content).toBe(
      ["line A", "line A", "ours", "line C"].join("\n")
    );

    // baseLineForResult should map:
    // line 0 ("line A") → base line 0
    // line 1 ("line A") → null (extra line, no base equivalent)
    // line 2 ("ours")   → null (resolved block)
    // line 3 ("line C") → base line 2
    expect(result.baseLineForResult).toEqual([0, null, null, 2]);
  });

  it("maps context lines to base when user removed lines externally", () => {
    const base = ["line A", "line B", "line C", "line D"].join("\n");

    const blocksWithFewerContext: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["ours"],
        theirsLines: ["theirs"],
        baseLines: ["line C"],
        // User removed "line B" from the file
        contextBefore: ["line A"],
        contextAfter: ["line D"],
      },
    ];

    const result = buildMergedResult({
      conflictBlocks: blocksWithFewerContext,
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      baseContent: base,
    });

    expect(result.content).toBe(["line A", "ours", "line D"].join("\n"));

    // baseLineForResult should map:
    // line 0 ("line A") → base line 0 (base line 1 "line B" is skipped/deleted)
    // line 1 ("ours")   → null (resolved block)
    // line 2 ("line D") → base line 3
    expect(result.baseLineForResult).toEqual([0, null, 3]);
  });

  it("does not duplicate incoming lines across multiple blocks (ref 21106)", () => {
    const multiBase = ["a", "b", "c", "d", "e"].join("\n");
    const multiBlocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["ours-0"],
        theirsLines: ["theirs-0a", "theirs-0b"], // incoming longer than base
        baseLines: ["b"],
        contextBefore: ["a"],
        contextAfter: ["c"],
      },
      {
        blockIndex: 1,
        oursLines: ["ours-1"],
        theirsLines: ["theirs-1a", "theirs-1b"],
        baseLines: ["d"],
        contextBefore: ["c"],
        contextAfter: ["e"],
      },
    ];

    const result = buildMergedResult({
      conflictBlocks: multiBlocks,
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_INCOMING,
        1: BlockResolutionChoice.ACCEPT_INCOMING,
      },
      baseContent: multiBase,
    });

    expect(result.content).toBe(
      ["a", "theirs-0a", "theirs-0b", "c", "theirs-1a", "theirs-1b", "e"].join(
        "\n"
      )
    );
    // Each incoming line appears exactly once.
    const lines = result.content.split("\n");
    expect(lines.filter((l) => l === "theirs-0a").length).toBe(1);
    expect(lines.filter((l) => l === "theirs-1a").length).toBe(1);
    // Ranges reflect the shifted layout (block 1 moved down by block 0's growth).
    expect(result.resultBlockRanges).toEqual([
      { blockIndex: 0, startLine: 2, endLine: 3 },
      { blockIndex: 1, startLine: 5, endLine: 6 },
    ]);
  });

  describe("purely-additive block (empty base region)", () => {
    const additiveBlocks: ConflictBlock[] = [
      {
        blockIndex: 0,
        oursLines: ["ours\r"],
        theirsLines: ["theirs\r"],
        baseLines: [],
        contextBefore: ["header\r"],
        contextAfter: ["footer\r", ""],
      },
    ];
    const additiveBase = "header\r\nfooter\r\n";

    it("keeps a placeholder line in content but leaves it out of diskContent while unresolved", () => {
      const result = buildMergedResult({
        conflictBlocks: additiveBlocks,
        blockResolutions: {},
        baseContent: additiveBase,
      });

      expect(result.content).toBe("header\r\n\nfooter\r\n");
      expect(result.diskContent).toBe("header\r\nfooter\r\n");
      expect(result.resultBlockRanges).toEqual([
        { blockIndex: 0, startLine: 2, endLine: 2, isPlaceholder: true },
      ]);
    });

    it("leaves the placeholder out of diskContent when the block is ignored", () => {
      const result = buildMergedResult({
        conflictBlocks: additiveBlocks,
        blockResolutions: { 0: BlockResolutionChoice.IGNORE },
        baseContent: additiveBase,
      });

      expect(result.diskContent).toBe("header\r\nfooter\r\n");
    });

    it("writes the accepted side and no placeholder once resolved", () => {
      const result = buildMergedResult({
        conflictBlocks: additiveBlocks,
        blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
        baseContent: additiveBase,
      });

      expect(result.diskContent).toBe("header\r\nours\r\nfooter\r\n");
      expect(result.diskContent).toBe(result.content);
      expect(result.resultBlockRanges[0].isPlaceholder).toBeUndefined();
    });
  });
});
