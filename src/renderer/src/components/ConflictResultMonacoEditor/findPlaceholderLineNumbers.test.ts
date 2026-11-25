// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { findPlaceholderLineNumbers } from "./findPlaceholderLineNumbers";

function fakeModel(
  lines: string[],
  ranges: Record<string, { startLineNumber: number; endLineNumber: number }>
) {
  return {
    getDecorationRange: (id: string) => ranges[id] ?? null,
    getLineContent: (ln: number) => lines[ln - 1],
  };
}

const trackedRanges = [
  { blockIndex: 0, rangeId: "r0" },
  { blockIndex: 1, rangeId: "r1" },
];

describe("findPlaceholderLineNumbers", () => {
  it("returns the empty line of each placeholder block", () => {
    const model = fakeModel(["a", "", "b", "x"], {
      r0: { startLineNumber: 2, endLineNumber: 2 },
      r1: { startLineNumber: 4, endLineNumber: 4 },
    });

    expect(
      findPlaceholderLineNumbers(model, trackedRanges, { 0: true }, {})
    ).toEqual([2]);
  });

  it("keeps a placeholder the user typed into", () => {
    const model = fakeModel(["a", "typed", "b"], {
      r0: { startLineNumber: 2, endLineNumber: 2 },
    });

    expect(
      findPlaceholderLineNumbers(model, trackedRanges, { 0: true }, {})
    ).toEqual([]);
  });

  it("keeps an empty line in a manually edited block", () => {
    const model = fakeModel(["a", "", "b"], {
      r0: { startLineNumber: 2, endLineNumber: 2 },
    });

    expect(
      findPlaceholderLineNumbers(model, trackedRanges, { 0: true }, { 0: true })
    ).toEqual([]);
  });

  it("keeps a block that grew past one line", () => {
    const model = fakeModel(["a", "", "", "b"], {
      r0: { startLineNumber: 2, endLineNumber: 3 },
    });

    expect(
      findPlaceholderLineNumbers(model, trackedRanges, { 0: true }, {})
    ).toEqual([]);
  });
});
