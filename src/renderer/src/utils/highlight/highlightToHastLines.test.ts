// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  highlightToHastLines,
  MAX_HIGHLIGHT_CHARS,
} from "./highlightToHastLines";
import { lowlight } from "./lowlight";

describe("highlightToHastLines size guard", () => {
  it("skips highlightAuto for content over the size limit", () => {
    const auto = vi.spyOn(lowlight, "highlightAuto");
    const big = "a".repeat(MAX_HIGHLIGHT_CHARS + 1);

    const { hast } = highlightToHastLines(undefined, big);

    expect(auto).not.toHaveBeenCalled();
    expect(hast).toEqual([[{ type: "text", value: big }]]);
    auto.mockRestore();
  });

  it("skips lowlight.highlight for a registered language over the limit", () => {
    const highlight = vi.spyOn(lowlight, "highlight");
    const big = "y".repeat(MAX_HIGHLIGHT_CHARS + 1);

    highlightToHastLines("typescript", big);

    expect(highlight).not.toHaveBeenCalled();
    highlight.mockRestore();
  });

  it("splits oversized content into plain-text lines by newline", () => {
    const line = "x".repeat(200_000);
    const big = `${line}\n${line}\n${line}`;

    const { hast } = highlightToHastLines(undefined, big);

    expect(hast).toHaveLength(3);
    for (const l of hast) {
      expect(l).toEqual([{ type: "text", value: line }]);
    }
  });

  it("still highlights content under the limit", () => {
    const auto = vi.spyOn(lowlight, "highlightAuto");

    highlightToHastLines(undefined, "const x = 1;");

    expect(auto).toHaveBeenCalled();
    auto.mockRestore();
  });

  it("produces highlighted spans for sub-threshold recognized content", () => {
    const { hast } = highlightToHastLines("typescript", "const x = 1;");

    const hasSpan = hast.some((line) =>
      line.some((node) => node.type === "element")
    );
    expect(hasSpan).toBe(true);
  });

  it("highlights at exactly the limit but skips one char over", () => {
    // Mock the highlighter: we only assert whether it is invoked, and running
    // it for real on a 500k-char string is the exact slow path under test.
    const highlight = vi
      .spyOn(lowlight, "highlight")
      .mockReturnValue({ type: "root", children: [] });

    highlightToHastLines("typescript", "a".repeat(MAX_HIGHLIGHT_CHARS));
    expect(highlight).toHaveBeenCalledTimes(1);

    highlight.mockClear();
    highlightToHastLines("typescript", "a".repeat(MAX_HIGHLIGHT_CHARS + 1));
    expect(highlight).not.toHaveBeenCalled();

    highlight.mockRestore();
  });
});
