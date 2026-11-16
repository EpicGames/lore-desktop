// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { parseConflictMarkers } from "./parseConflictMarkers";

describe("parseConflictMarkers", () => {
  it("parses a single conflict block", () => {
    const content = [
      "line before",
      "<<<<<<< mine",
      "ours line 1",
      "ours line 2",
      "=======",
      "theirs line 1",
      ">>>>>>> theirs",
      "line after",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      blockIndex: 0,
      oursLines: ["ours line 1", "ours line 2"],
      theirsLines: ["theirs line 1"],
      baseLines: [],
      contextBefore: ["line before"],
      contextAfter: ["line after"],
    });
  });

  it("returns empty array for file with no conflict markers", () => {
    const content = "just some\nnormal content\nno conflicts";
    expect(parseConflictMarkers(content)).toEqual([]);
  });

  it("parses multiple conflict blocks with sequential indices", () => {
    const content = [
      "header",
      "<<<<<<< mine",
      "ours A",
      "=======",
      "theirs A",
      ">>>>>>> theirs",
      "between blocks",
      "<<<<<<< mine",
      "ours B",
      "=======",
      "theirs B",
      ">>>>>>> theirs",
      "<<<<<<< mine",
      "ours C",
      "=======",
      "theirs C",
      ">>>>>>> theirs",
      "footer",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].blockIndex).toBe(0);
    expect(blocks[0].oursLines).toEqual(["ours A"]);
    expect(blocks[0].theirsLines).toEqual(["theirs A"]);
    expect(blocks[0].baseLines).toEqual([]);
    expect(blocks[0].contextBefore).toEqual(["header"]);
    expect(blocks[0].contextAfter).toEqual(["between blocks"]);

    expect(blocks[1].blockIndex).toBe(1);
    expect(blocks[1].oursLines).toEqual(["ours B"]);
    expect(blocks[1].theirsLines).toEqual(["theirs B"]);
    expect(blocks[1].contextBefore).toEqual(["between blocks"]);
    expect(blocks[1].contextAfter).toEqual([]);

    expect(blocks[2].blockIndex).toBe(2);
    expect(blocks[2].oursLines).toEqual(["ours C"]);
    expect(blocks[2].theirsLines).toEqual(["theirs C"]);
    expect(blocks[2].contextAfter).toEqual(["footer"]);
  });

  it("returns empty array for malformed markers — missing separator", () => {
    const content = ["<<<<<<< mine", "ours line", ">>>>>>> theirs"].join("\n");

    expect(parseConflictMarkers(content)).toEqual([]);
  });

  it("returns empty array for malformed markers — missing end marker", () => {
    const content = [
      "<<<<<<< mine",
      "ours line",
      "=======",
      "theirs line",
    ].join("\n");

    expect(parseConflictMarkers(content)).toEqual([]);
  });

  it("handles empty ours and theirs sections", () => {
    const content = ["<<<<<<< mine", "=======", ">>>>>>> theirs"].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].oursLines).toEqual([]);
    expect(blocks[0].theirsLines).toEqual([]);
    expect(blocks[0].baseLines).toEqual([]);
  });

  it("handles markers with additional text after marker prefix", () => {
    const content = [
      "<<<<<<< HEAD",
      "ours content",
      "=======",
      "theirs content",
      ">>>>>>> feature/branch-name",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].oursLines).toEqual(["ours content"]);
    expect(blocks[0].theirsLines).toEqual(["theirs content"]);
  });

  it("parses diff3 format with ||||||| base marker", () => {
    const content = [
      "First file added to Lore by Jane Doe.",
      "<<<<<<< ours",
      "Week 2. No p5.",
      "||||||| original",
      "Week 2. No p4.",
      "=======",
      "Week 2. No p66",
      ">>>>>>> theirs",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].oursLines).toEqual(["Week 2. No p5."]);
    expect(blocks[0].theirsLines).toEqual(["Week 2. No p66"]);
    expect(blocks[0].baseLines).toEqual(["Week 2. No p4."]);
    expect(blocks[0].contextBefore).toEqual([
      "First file added to Lore by Jane Doe.",
    ]);
  });

  it("parses multi-block diff3 with empty ours and trailing content", () => {
    const content = [
      "<<<<<<< ours",
      "Playgrounddd repo",
      "",
      "To be used by the Lore team now",
      "",
      "||||||| original",
      "Playground repo",
      "=======",
      "Hello!",
      "",
      "Playyyground repo",
      ">>>>>>> theirs",
      "",
      "<<<<<<< ours",
      "||||||| original",
      "To be used by the Lore team",
      "=======",
      "To be used by the Lore team later",
      ">>>>>>> theirs",
      "",
      "Test 1234",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(2);

    // Block 0: ours includes trailing empty line before |||||||
    expect(blocks[0].oursLines).toEqual([
      "Playgrounddd repo",
      "",
      "To be used by the Lore team now",
      "",
    ]);
    expect(blocks[0].theirsLines).toEqual(["Hello!", "", "Playyyground repo"]);
    expect(blocks[0].baseLines).toEqual(["Playground repo"]);
    expect(blocks[0].contextBefore).toEqual([]);
    expect(blocks[0].contextAfter).toEqual([""]);

    // Block 1: ours is empty (<<<<<<< ours immediately followed by |||||||)
    expect(blocks[1].oursLines).toEqual([]);
    expect(blocks[1].theirsLines).toEqual([
      "To be used by the Lore team later",
    ]);
    expect(blocks[1].baseLines).toEqual(["To be used by the Lore team"]);
    expect(blocks[1].contextBefore).toEqual([""]);
    expect(blocks[1].contextAfter).toEqual(["", "Test 1234"]);
  });

  it("parses diff3 format with empty base section", () => {
    const content = [
      "<<<<<<< ours",
      "new line",
      "|||||||",
      "=======",
      "other new line",
      ">>>>>>> theirs",
    ].join("\n");

    const blocks = parseConflictMarkers(content);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].oursLines).toEqual(["new line"]);
    expect(blocks[0].theirsLines).toEqual(["other new line"]);
    expect(blocks[0].baseLines).toEqual([]);
  });

  describe("no trailing newline (embedded markers)", () => {
    it("handles separator on same line as ours content", () => {
      const content =
        "<<<<<<< ours\nour line=======\ntheir line\n>>>>>>> theirs";

      const blocks = parseConflictMarkers(content);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].oursLines).toEqual(["our line"]);
      expect(blocks[0].theirsLines).toEqual(["their line"]);
    });

    it("handles diff3 base marker on same line as ours content", () => {
      const content =
        "<<<<<<< ours\nour line||||||| original\nbase line\n=======\ntheir line\n>>>>>>> theirs";

      const blocks = parseConflictMarkers(content);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].oursLines).toEqual(["our line"]);
      expect(blocks[0].baseLines).toEqual(["base line"]);
      expect(blocks[0].theirsLines).toEqual(["their line"]);
    });

    it("handles context before ours start with no trailing newline", () => {
      const content =
        "context<<<<<<< ours\nour line\n=======\ntheir line\n>>>>>>> theirs";

      const blocks = parseConflictMarkers(content);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].contextBefore).toEqual(["context"]);
      expect(blocks[0].oursLines).toEqual(["our line"]);
      expect(blocks[0].theirsLines).toEqual(["their line"]);
    });

    it("handles diff3 with theirs end marker concatenated (real-world case)", () => {
      const content = [
        "First file added to Lore by Jane Doe.",
        "<<<<<<< ours",
        "Week 2. No p66",
        "||||||| original",
        "Week 2. No p4.",
        "=======",
        "Week 2. No p4.",
        "long branch test>>>>>>> theirs",
      ].join("\n");

      const blocks = parseConflictMarkers(content);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].oursLines).toEqual(["Week 2. No p66"]);
      expect(blocks[0].baseLines).toEqual(["Week 2. No p4."]);
      expect(blocks[0].theirsLines).toEqual([
        "Week 2. No p4.",
        "long branch test",
      ]);
      expect(blocks[0].contextBefore).toEqual([
        "First file added to Lore by Jane Doe.",
      ]);
      expect(blocks[0].contextAfter).toEqual([]);
    });

    it("does not split longer runs of marker characters", () => {
      // 8 greater-than signs should not be treated as an embedded marker
      const content =
        "<<<<<<< ours\nour line\n=======\ntheir line>>>>>>>> not a marker\n>>>>>>> theirs";

      const blocks = parseConflictMarkers(content);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].theirsLines).toEqual([
        "their line>>>>>>>> not a marker",
      ]);
    });
  });
});
