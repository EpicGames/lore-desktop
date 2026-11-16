// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { BlockLineRange, ConflictBlock } from "@shared/conflicts";

export interface MappedConflictBlock extends ConflictBlock {
  lineRange: BlockLineRange | null;
}

// Maps each conflict block's ours/theirs lines to line ranges in the
// ~mine and ~theirs files. Unmatched blocks get lineRange: null.
export function mapBlocksToLineRanges(
  blocks: ConflictBlock[],
  mineContent: string,
  theirsContent: string
): MappedConflictBlock[] {
  const mineLines = mineContent.split("\n");
  const theirsLines = theirsContent.split("\n");

  let mineSearchStart = 0;
  let theirsSearchStart = 0;

  return blocks.map((block) => {
    const mineRange = findSequence(mineLines, block.oursLines, mineSearchStart);
    const theirsRange = findSequence(
      theirsLines,
      block.theirsLines,
      theirsSearchStart
    );

    if (!mineRange || !theirsRange) {
      return { ...block, lineRange: null };
    }

    // Advance search cursors past matched ranges for next block
    mineSearchStart = mineRange.end + 1;
    theirsSearchStart = theirsRange.end + 1;

    return {
      ...block,
      lineRange: {
        mineStartLine: mineRange.start,
        mineEndLine: mineRange.end,
        theirsStartLine: theirsRange.start,
        theirsEndLine: theirsRange.end,
      },
    };
  });
}

function findSequence(
  haystack: string[],
  needle: string[],
  startFrom: number
): { start: number; end: number } | null {
  if (needle.length === 0) {
    // Empty block — position it at the search cursor (zero-width range)
    return { start: startFrom, end: startFrom - 1 };
  }

  for (let i = startFrom; i <= haystack.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      return { start: i, end: i + needle.length - 1 };
    }
  }

  return null;
}
