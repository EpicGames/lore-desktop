// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BlockResolutionChoice } from "@shared/conflicts";

import type { BlockResolutions, ConflictBlock } from "@shared/conflicts";

export type ResultBlockRange = {
  blockIndex: number;
  startLine: number; // 1-based
  endLine: number; // 1-based
  // The block shows a placeholder empty line that must never reach disk.
  isPlaceholder?: true;
};

export function buildMergedResult(params: {
  conflictBlocks: ConflictBlock[];
  blockResolutions: BlockResolutions;
  baseContent: string;
}): {
  content: string;
  // `content` without placeholder lines: what is written to the working file.
  diskContent: string;
  isFullyResolved: boolean;
  resultBlockRanges: ResultBlockRange[];
  // Per-line base correspondence. null entry = line has no base equivalent (insertion).
  // A number entry = the 0-indexed base line this result line maps to.
  baseLineForResult: (number | null)[];
} {
  const { conflictBlocks, blockResolutions, baseContent } = params;
  const baseSplitLines = baseContent.split("\n");

  if (conflictBlocks.length === 0) {
    return {
      content: baseContent,
      diskContent: baseContent,
      isFullyResolved: true,
      resultBlockRanges: [],
      baseLineForResult: Array.from(
        { length: baseSplitLines.length },
        (_, i) => i
      ),
    };
  }

  const resultLines: string[] = [];
  const baseLineForResult: (number | null)[] = [];
  const resultBlockRanges: ResultBlockRange[] = [];
  const placeholderLines: Record<number, true> = {};
  let allResolved = true;
  let baseCursor = 0;

  for (let i = 0; i < conflictBlocks.length; i++) {
    const block = conflictBlocks[i];

    // Only emit contextBefore for the first block; subsequent gaps
    // were already emitted as contextAfter of the previous block.
    if (i === 0) {
      baseCursor = mapContextToBase(
        block.contextBefore,
        baseSplitLines,
        baseCursor,
        resultLines,
        baseLineForResult
      );
    }

    const blockStartLine = resultLines.length;
    const choice = blockResolutions[block.blockIndex];
    const blockBaseSize = getBlockBaseSize(block, baseSplitLines, baseCursor);
    const isResolvedChange =
      choice !== undefined && choice !== BlockResolutionChoice.IGNORE;

    if (choice === BlockResolutionChoice.ACCEPT_CURRENT) {
      resultLines.push(...block.oursLines);
    } else if (choice === BlockResolutionChoice.ACCEPT_INCOMING) {
      resultLines.push(...block.theirsLines);
    } else if (choice === BlockResolutionChoice.ACCEPT_BOTH) {
      resultLines.push(...block.oursLines);
      resultLines.push(...block.theirsLines);
    } else {
      const baseRegionLines = getBaseRegionLines(block, baseSplitLines);
      // Empty base region (both sides added content): a placeholder line gives
      // the block a trackable line in the editor; disk writes drop it.
      if (baseRegionLines.length > 0) {
        resultLines.push(...baseRegionLines);
      } else {
        placeholderLines[resultLines.length] = true;
        resultLines.push("");
      }
      if (choice !== BlockResolutionChoice.IGNORE) {
        allResolved = false;
      }
    }

    const resolvedCount = resultLines.length - blockStartLine;
    for (let j = 0; j < resolvedCount; j++) {
      if (isResolvedChange) {
        // Resolved block lines have no base equivalent — always inserts
        baseLineForResult.push(null);
      } else {
        // IGNORE/unresolved: map to the corresponding base line
        baseLineForResult.push(j < blockBaseSize ? baseCursor + j : null);
      }
    }
    baseCursor += blockBaseSize;

    const blockEndLine = resultLines.length - 1;
    resultBlockRanges.push({
      blockIndex: block.blockIndex,
      startLine: blockStartLine + 1,
      endLine: blockEndLine + 1,
      ...(placeholderLines[blockStartLine] && { isPlaceholder: true }),
    });

    baseCursor = mapContextToBase(
      block.contextAfter,
      baseSplitLines,
      baseCursor,
      resultLines,
      baseLineForResult
    );
  }

  const content = resultLines.join("\n");
  return {
    content,
    diskContent: resultBlockRanges.some((r) => r.isPlaceholder)
      ? resultLines.filter((_, i) => !placeholderLines[i]).join("\n")
      : content,
    isFullyResolved: allResolved,
    resultBlockRanges,
    baseLineForResult,
  };
}

/**
 * Maps context lines to their base equivalents using a greedy forward scan.
 * Each context line is matched to the next unmatched base line with identical
 * content. Unmatched context lines are treated as insertions (null mapping).
 * Skipped base lines are treated as deletions (no result line maps to them).
 *
 * This tolerates external edits (added/removed lines in context regions)
 * without invalidating the entire base mapping.
 *
 * @param baseEnd Upper bound in baseSplitLines for this context region.
 *   When unknown (e.g., last contextAfter), pass baseSplitLines.length.
 */
function mapContextToBase(
  contextLines: string[],
  baseSplitLines: string[],
  baseCursor: number,
  resultLines: string[],
  baseLineForResult: (number | null)[],
  baseEnd?: number
): number {
  const limit = baseEnd ?? baseSplitLines.length;
  let bc = baseCursor;

  for (const line of contextLines) {
    resultLines.push(line);

    // Look ahead in base for a matching line (bounded lookahead to avoid
    // pathological O(n²) on large files with many identical lines).
    const maxLookahead = Math.min(bc + contextLines.length + 5, limit);
    let matched = false;
    for (let k = bc; k < maxLookahead; k++) {
      if (baseSplitLines[k] === line) {
        // Skip any base lines before the match (deletions)
        bc = k + 1;
        baseLineForResult.push(k);
        matched = true;
        break;
      }
    }
    if (!matched) {
      baseLineForResult.push(null);
    }
  }

  return bc;
}

function getBlockBaseSize(
  block: ConflictBlock,
  baseLines: string[],
  baseCursor: number
): number {
  if (block.baseLines.length > 0) {
    return block.baseLines.length;
  }
  return findRegionEnd(baseLines, block.contextAfter, baseCursor) - baseCursor;
}

// Uses diff3 baseLines when available, falls back to context matching for non-diff3.
function getBaseRegionLines(
  block: ConflictBlock,
  baseLines: string[]
): string[] {
  if (block.baseLines.length > 0) {
    return block.baseLines;
  }

  const regionStart = findRegionStart(baseLines, block.contextBefore, 0);
  const regionEnd = findRegionEnd(baseLines, block.contextAfter, regionStart);
  return baseLines.slice(regionStart, regionEnd);
}

const CONTEXT_MATCH_LINES = 3;

function matchesSequence(
  lines: string[],
  sequence: string[],
  startIdx: number
): boolean {
  for (let j = 0; j < sequence.length; j++) {
    if (lines[startIdx + j] !== sequence[j]) return false;
  }
  return true;
}

function findRegionStart(
  baseLines: string[],
  contextBefore: string[],
  searchFrom: number
): number {
  if (contextBefore.length === 0) return searchFrom;

  // Match last N context lines as a sequence to avoid false matches on empty lines
  const matchCount = Math.min(contextBefore.length, CONTEXT_MATCH_LINES);
  const contextTail = contextBefore.slice(-matchCount);

  for (let i = searchFrom; i <= baseLines.length - matchCount; i++) {
    if (matchesSequence(baseLines, contextTail, i)) {
      return i + matchCount;
    }
  }

  const lastContextLine = contextBefore[contextBefore.length - 1];
  for (let i = searchFrom; i < baseLines.length; i++) {
    if (baseLines[i] === lastContextLine) {
      return i + 1;
    }
  }
  return searchFrom;
}

function findRegionEnd(
  baseLines: string[],
  contextAfter: string[],
  regionStart: number
): number {
  if (contextAfter.length === 0) return baseLines.length;

  const matchCount = Math.min(contextAfter.length, CONTEXT_MATCH_LINES);
  const contextHead = contextAfter.slice(0, matchCount);

  for (let i = regionStart; i <= baseLines.length - matchCount; i++) {
    if (matchesSequence(baseLines, contextHead, i)) {
      return i;
    }
  }

  const firstContextLine = contextAfter[0];
  for (let i = regionStart; i < baseLines.length; i++) {
    if (baseLines[i] === firstContextLine) {
      return i;
    }
  }
  return baseLines.length;
}
