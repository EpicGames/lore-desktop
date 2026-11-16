// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type * as Diff from "diff";

export type LineRange = [number, number];

// Given a similar set of diff changes
// [
//   { added: false, removed: false, value: "      ", count: 6 },
//   { count: 11, added: false, removed: false, value: "- id: fix-byte-order-" },
//   { count: 1, added: true, removed: false, value: "marker1234" },
// ];
// It counts the text length and returns the absolute range for the added or removed sections
// from a text-only standpoint
export const lineRangesFromCharDiffs = (
  diffLine: Diff.ChangeObject<string>[],
  pick: "added" | "removed"
) => {
  const ranges: LineRange[] = [];
  let cursor = 0;
  for (const line of diffLine) {
    const length = line.value.length;
    if (pick === "added" && line.added) {
      ranges.push([cursor, cursor + length]);
    }
    if (pick === "removed" && line.removed) {
      ranges.push([cursor, cursor + length]);
    }
    cursor += length;
  }
  return ranges;
};
