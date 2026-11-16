// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector, lruMemoize } from "@reduxjs/toolkit";
import { decodeWithBom } from "@renderer/utils/decodeWithBom";
import {
  mapBlocksToLineRanges,
  type MappedConflictBlock,
} from "@renderer/utils/mapBlocksToLineRanges";
import { parseConflictMarkers } from "@renderer/utils/parseConflictMarkers";
import { diffBaseToTarget } from "@renderer/utils/patchUtils";
import config from "@shared/config";

import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { buildRowsFromParsedDiff } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";
import {
  BASE_SUFFIX,
  MINE_SUFFIX,
  THEIRS_SUFFIX,
} from "./lastLoadedRepositoryFileTreeSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryStatusRevisionSelector,
} from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { RowItem } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";
import type { FileMetadata } from "../actions/filesTreeLoadFile";
import type { Change } from "@renderer/utils/highlight/gitDiffParse";

export type ConflictResolvedRows = {
  ours: {
    rows: RowItem[];
    rowsCount: number;
    content: string;
    size?: number;
    metadata: FileMetadata | null;
  };
  theirs: {
    rows: RowItem[];
    rowsCount: number;
    content: string;
    size?: number;
    metadata: FileMetadata | null;
  };
  base: {
    rows: RowItem[];
    rowsCount: number;
    content: string;
    size?: number;
    metadata: FileMetadata | null;
  };
  conflictBlocks: MappedConflictBlock[];
  maxLineLength: number;
  // Current branch deleted the file (no current-side content).
  isCurrentFileDeleted: boolean;
  // Incoming branch deleted the file (no incoming-side content).
  isIncomingFileDeleted: boolean;
};

function maxLineLengthOf(content: string): number {
  let max = 0;
  let start = 0;
  for (let i = 0; i <= content.length; i++) {
    if (i === content.length || content[i] === "\n") {
      if (i - start > max) max = i - start;
      start = i + 1;
    }
  }
  return max;
}

export const selectedFileConflictResolvedRowsSelector = createSelector(
  [
    fileTreeSelectedPathSelector,
    lastLoadedRepositoryIdSelector,
    lastLoadedRepositoryStatusRevisionSelector,
    (state: RootState) => state.filesTree.files,
    (state: RootState) => state.submitFlow.conflictOriginalContents,
  ],
  // Pluck repo id/revision (not the whole repo) so a status reload doesn't
  // invalidate this and remount the conflict view (a flash).
  (
    path,
    repositoryId,
    statusRevision,
    filesState,
    conflictOriginalContents
  ): ConflictResolvedRows | null => {
    if (!path || !repositoryId || !statusRevision) {
      return null;
    }

    const hashId = statusRevision.revisionLocal;
    const filesBucket = filesState[hashId];
    if (!filesBucket) {
      return null;
    }

    const basePath = `${path}${BASE_SUFFIX}`;
    const minePath = `${path}${MINE_SUFFIX}`;
    const theirsPath = `${path}${THEIRS_SUFFIX}`;

    const baseFile = filesBucket[basePath];
    const mineFile = filesBucket[minePath];
    const theirsFile = filesBucket[theirsPath];
    const mainFile = filesBucket[path];

    // Not a conflict if no variants. A current-deleted file has no ~base, so we
    // can't gate on baseFile alone.
    if (!baseFile && !mineFile && !theirsFile) {
      return null;
    }

    const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
    // Init-time backup (initConflictFile); survives a resolution emptying the
    // file so deleted-side detection stays stable after accept.
    const originalContent =
      conflictOriginalContents?.[repositoryId]?.[normalizedPath];
    const mainContent =
      originalContent ?? (mainFile ? decodeWithBom(mainFile.file.content) : "");

    // A missing variant loads as an empty (byteLength 0) entry, so detect an
    // absent side by content, not presence.
    const mineHasContent = (mineFile?.file.byteLength ?? 0) > 0;
    const theirsHasContent = (theirsFile?.file.byteLength ?? 0) > 0;
    const mainHasContent = mainContent.length > 0;

    // Remote-deleted / local-modified: no ~mine, so the current side is the
    // working-copy file. !theirsHasContent excludes normal both-modified.
    const useMainAsCurrent =
      !mineHasContent && !theirsHasContent && mainHasContent;
    const currentFile = useMainAsCurrent ? mainFile : mineFile;

    // No ~base for some conflicts (e.g. current-deleted); use an empty base.
    const baseContent = baseFile ? decodeWithBom(baseFile.file.content) : "";
    // currentFile is absent when we deleted the file and remote made a change
    const mineContent = useMainAsCurrent
      ? mainContent
      : mineFile
        ? decodeWithBom(mineFile.file.content)
        : "";
    // theirsFile may be absent when the remote side deleted the file
    const theirsContent = theirsFile
      ? decodeWithBom(theirsFile.file.content)
      : "";

    let mineDiff: Change[] = [];
    let theirsDiff: Change[] = [];

    try {
      mineDiff = diffBaseToTarget(path, baseContent, mineContent);
      theirsDiff = diffBaseToTarget(path, baseContent, theirsContent);
    } catch {
      mineDiff = [];
      theirsDiff = [];
    }

    const baseRows = buildRowsFromParsedDiff({
      path,
      content: baseContent,
      parsedDiff: null,
    });
    const oursRaw = buildRowsFromParsedDiff({
      path,
      content: mineContent,
      parsedDiff: mineDiff.length ? mineDiff : null,
    });
    const theirsRaw = buildRowsFromParsedDiff({
      path,
      content: theirsContent,
      parsedDiff: theirsDiff.length ? theirsDiff : null,
    });

    const oursRows = {
      ...oursRaw,
      rows: classifyDiffRows(oursRaw.rows),
    };
    const theirsRows = {
      ...theirsRaw,
      rows: classifyDiffRows(theirsRaw.rows),
    };

    const conflictBlocks = parseConflictMarkers(mainContent);

    const mappedBlocks = mapBlocksToLineRanges(
      conflictBlocks,
      mineContent,
      theirsContent
    );

    const oursRanges = mappedBlocks
      .filter((b) => b.lineRange)
      .map((b) => {
        const lr = b.lineRange!;
        return {
          start: lr.mineStartLine + 1,
          end: lr.mineEndLine + 1,
          blockIndex: b.blockIndex,
        };
      });

    const theirsRanges = mappedBlocks
      .filter((b) => b.lineRange)
      .map((b) => {
        const lr = b.lineRange!;
        return {
          start: lr.theirsStartLine + 1,
          end: lr.theirsEndLine + 1,
          blockIndex: b.blockIndex,
        };
      });

    annotateBlockRows(oursRows.rows, oursRanges);
    annotateBlockRows(theirsRows.rows, theirsRanges);

    // Override isInsert for context lines using structural base comparison
    // instead of relying on the diff algorithm, which can misalign empty lines.
    const baseSplitLines = baseContent.split("\n");

    fixContextInserts(
      oursRows.rows,
      mineContent,
      mappedBlocks,
      "mine",
      baseSplitLines
    );
    fixContextInserts(
      theirsRows.rows,
      theirsContent,
      mappedBlocks,
      "theirs",
      baseSplitLines
    );

    const aligned = alignRows(oursRows.rows, theirsRows.rows);

    const baseBlockRanges = computeBaseBlockRanges(mappedBlocks, baseContent);
    annotateBlockRows(baseRows.rows, baseBlockRanges);
    const equalized = alignBaseRows(
      baseRows.rows,
      aligned.ours,
      aligned.theirs
    );

    return {
      base: {
        ...baseRows,
        rows: equalized.base,
        content: baseContent,
        size: baseFile?.file.size ?? baseFile?.file.byteLength,
        metadata: baseFile?.metadata ?? null,
      },

      ours: {
        ...oursRows,
        rows: equalized.ours,
        content: mineContent,
        size: currentFile?.file.size ?? currentFile?.file.byteLength,
        metadata: currentFile?.metadata ?? null,
      },
      theirs: {
        ...theirsRows,
        rows: equalized.theirs,
        content: theirsContent,
        size: theirsFile?.file.size ?? theirsFile?.file.byteLength,
        metadata: theirsFile?.metadata ?? null,
      },
      conflictBlocks: mappedBlocks,
      maxLineLength: Math.max(
        maxLineLengthOf(mineContent),
        maxLineLengthOf(theirsContent),
        maxLineLengthOf(baseContent)
      ),
      // Exactly one side is deleted (both-false = normal both-modified).
      isCurrentFileDeleted: !mineHasContent && !useMainAsCurrent,
      isIncomingFileDeleted: !theirsHasContent && mainHasContent,
    };
  },
  {
    memoize: lruMemoize,
    memoizeOptions: { maxSize: config.highlightedFilesCache },
  }
);

// Classifies diff rows by pairing consecutive deleted+insert sequences.
// Paired inserts are modifications (both sides have a line). Unpaired
// inserts are additions (isAddition). Unpaired deletions stay as deleted rows.
function classifyDiffRows(rawRows: RowItem[]): RowItem[] {
  const result: RowItem[] = [];
  let i = 0;

  while (i < rawRows.length) {
    if (rawRows[i].kind === "deleted") {
      const deleted: RowItem[] = [];
      while (i < rawRows.length && rawRows[i].kind === "deleted") {
        deleted.push(rawRows[i++]);
      }
      const inserts: RowItem[] = [];
      while (i < rawRows.length) {
        const r = rawRows[i];
        if (r.kind !== "line" || !r.isInsert) break;
        inserts.push(rawRows[i++]);
      }

      const pairs = Math.min(deleted.length, inserts.length);

      // Modification pairs: drop deletions, keep inserts (isAddition stays unset)
      for (let j = 0; j < pairs; j++) {
        result.push(inserts[j]);
      }
      // Excess deletions → visible removed rows
      for (let j = pairs; j < deleted.length; j++) {
        result.push(deleted[j]);
      }
      // Excess inserts → pure additions
      for (let j = pairs; j < inserts.length; j++) {
        const row = inserts[j];
        if (row.kind === "line") row.isAddition = true;
        result.push(row);
      }
    } else {
      const row = rawRows[i];
      if (row.kind === "line" && row.isInsert) {
        // Insert not preceded by deletions → pure addition
        row.isAddition = true;
      }
      result.push(rawRows[i++]);
    }
  }

  return result;
}

// Overrides isInsert for context lines (outside block ranges) by comparing
// each line against its structurally corresponding base line. This avoids
// the Myers diff alignment ambiguity with identical lines (e.g. empty lines).
function fixContextInserts(
  rows: RowItem[],
  fileContent: string,
  blocks: MappedConflictBlock[],
  side: "mine" | "theirs",
  baseSplitLines: string[]
) {
  const fileLines = fileContent.split("\n");

  const sorted = blocks
    .filter((b) => b.lineRange !== null)
    .map((b) => {
      const lr = b.lineRange!;
      return {
        startLine: side === "mine" ? lr.mineStartLine : lr.theirsStartLine,
        endLine: side === "mine" ? lr.mineEndLine : lr.theirsEndLine,
        baseLines: b.baseLines,
        contextAfter: b.contextAfter,
      };
    })
    .sort((a, b) => a.startLine - b.startLine);

  // Build base-line map: for each file line (0-indexed), the corresponding
  // base line index, or null if inside a block.
  const baseLineMap: (number | null)[] = [];
  let fileCursor = 0;
  let baseCursor = 0;

  for (const block of sorted) {
    const isEmpty = block.endLine < block.startLine;

    // Map context lines before this block using greedy forward scan.
    // Each file line is matched to the next unmatched base line with
    // identical content. Unmatched lines get null (insertions).
    const contextEnd = block.startLine;
    while (fileCursor < contextEnd) {
      const line = fileLines[fileCursor];
      const maxLookahead = Math.min(
        baseCursor + (contextEnd - fileCursor) + 5,
        baseSplitLines.length
      );
      let matched = false;
      for (let k = baseCursor; k < maxLookahead; k++) {
        if (baseSplitLines[k] === line) {
          baseCursor = k + 1;
          baseLineMap.push(k);
          matched = true;
          break;
        }
      }
      if (!matched) {
        baseLineMap.push(null);
      }
      fileCursor++;
    }

    if (!isEmpty) {
      for (let i = block.startLine; i <= block.endLine; i++) {
        baseLineMap.push(null);
        fileCursor++;
      }
    }

    // For diff3, baseLines.length is the exact count. For non-diff3,
    // find where contextAfter starts in the base to determine block size.
    const baseSize =
      block.baseLines.length > 0
        ? block.baseLines.length
        : findContextInBase(baseSplitLines, block.contextAfter, baseCursor) -
          baseCursor;
    baseCursor += baseSize;
  }

  // Map trailing context after the last block
  while (fileCursor < fileLines.length) {
    const line = fileLines[fileCursor];
    const maxLookahead = Math.min(
      baseCursor + (fileLines.length - fileCursor) + 5,
      baseSplitLines.length
    );
    let matched = false;
    for (let k = baseCursor; k < maxLookahead; k++) {
      if (baseSplitLines[k] === line) {
        baseCursor = k + 1;
        baseLineMap.push(k);
        matched = true;
        break;
      }
    }
    if (!matched) {
      baseLineMap.push(null);
    }
    fileCursor++;
  }

  for (const row of rows) {
    if (row.kind !== "line") continue;
    if (row.conflictBlockIndex !== undefined) continue;

    const idx = row.lineNumber - 1;
    const baseLn = baseLineMap[idx];

    if (baseLn === null || baseLn === undefined) {
      row.isInsert = true;
    } else {
      row.isInsert =
        baseLn >= baseSplitLines.length ||
        fileLines[idx] !== baseSplitLines[baseLn];
    }
  }
}

// Aligns two row arrays by walking them in lockstep. Non-conflicting insert
// rows on one side get a matching spacer on the other. Conflict blocks are
// collected as groups and the shorter side is padded with spacers.
function alignRows(
  oursRows: RowItem[],
  theirsRows: RowItem[]
): { ours: RowItem[]; theirs: RowItem[] } {
  const ours: RowItem[] = [];
  const theirs: RowItem[] = [];

  let oi = 0;
  let ti = 0;

  const isNonBlockAddition = (row: RowItem) =>
    row.kind === "line" &&
    row.isAddition &&
    row.conflictBlockIndex === undefined;

  while (oi < oursRows.length || ti < theirsRows.length) {
    const oRow = oursRows[oi];
    const tRow = theirsRows[ti];

    if (!oRow) {
      theirs.push(theirsRows[ti++]);
      ours.push({ kind: "spacer", hast: tRow.hast });
      continue;
    }
    if (!tRow) {
      ours.push(oursRows[oi++]);
      theirs.push({ kind: "spacer", hast: oRow.hast });
      continue;
    }

    // Conflict block: collect all block rows from both sides and pad shorter
    const oInBlock =
      oRow.conflictBlockIndex !== undefined && oRow.kind !== "spacer";
    const tInBlock =
      tRow.conflictBlockIndex !== undefined && tRow.kind !== "spacer";

    if (oInBlock || tInBlock) {
      const blockIdx = oInBlock
        ? oRow.conflictBlockIndex
        : tRow.conflictBlockIndex;
      const oBlock: RowItem[] = [];
      while (
        oi < oursRows.length &&
        oursRows[oi].conflictBlockIndex === blockIdx
      ) {
        oBlock.push(oursRows[oi++]);
      }
      const tBlock: RowItem[] = [];
      while (
        ti < theirsRows.length &&
        theirsRows[ti].conflictBlockIndex === blockIdx
      ) {
        tBlock.push(theirsRows[ti++]);
      }

      ours.push(...oBlock);
      theirs.push(...tBlock);

      const diff = oBlock.length - tBlock.length;
      if (diff > 0) {
        for (let i = oBlock.length - diff; i < oBlock.length; i++)
          theirs.push({
            kind: "spacer",
            hast: oBlock[i].hast,
            conflictBlockIndex: blockIdx,
          });
      } else if (diff < 0) {
        for (let i = tBlock.length + diff; i < tBlock.length; i++)
          ours.push({
            kind: "spacer",
            hast: tBlock[i].hast,
            conflictBlockIndex: blockIdx,
          });
      }
      continue;
    }

    const oExtra = isNonBlockAddition(oRow);
    const tExtra = isNonBlockAddition(tRow);

    if (!oExtra && !tExtra) {
      // Both are shared rows (context or modification) — advance together
      ours.push(oursRows[oi++]);
      theirs.push(theirsRows[ti++]);
    } else if (oExtra && !tExtra) {
      ours.push(oursRows[oi++]);
      theirs.push({ kind: "spacer", hast: oRow.hast });
    } else if (!oExtra && tExtra) {
      theirs.push(theirsRows[ti++]);
      ours.push({ kind: "spacer", hast: tRow.hast });
    } else {
      // Both have additions at the same gap — pair them
      ours.push(oursRows[oi++]);
      theirs.push(theirsRows[ti++]);
    }
  }

  return { ours, theirs };
}

// Two-pass annotation of conflictBlockIndex using sorted, non-overlapping
// ranges. First pass tags "line" rows whose lineNumber falls within a range.
// Second pass propagates the blockIndex to "deleted" and "spacer" rows that
// sit between two line rows belonging to the same block (e.g. interleaved
// deleted lines inside a conflict region).
function annotateBlockRows(
  rows: RowItem[],
  ranges: { start: number; end: number; blockIndex: number }[]
) {
  if (ranges.length === 0) return;

  // Pass 1: tag line rows
  let rangeIdx = 0;
  for (const row of rows) {
    if (row.kind !== "line") continue;
    while (rangeIdx < ranges.length && row.lineNumber > ranges[rangeIdx].end) {
      rangeIdx++;
    }
    if (rangeIdx >= ranges.length) break;
    if (row.lineNumber >= ranges[rangeIdx].start) {
      row.conflictBlockIndex = ranges[rangeIdx].blockIndex;
    }
  }

  // Pass 2: tag non-line rows whose nearest line-row neighbor belongs to
  // a block. This covers three cases:
  //  - Leading deletes: deleted rows before the first line of a block
  //  - Interleaved deletes: deleted rows between two lines of the same block
  //  - Trailing deletes: deleted rows after the last block line, before
  //    the first context line (lineNumber === block range end + 1)
  const rangeEnd: Record<number, number> = {};
  for (const range of ranges) {
    rangeEnd[range.blockIndex] = range.end;
  }

  for (let r = 0; r < rows.length; r++) {
    if (rows[r].kind === "line" || rows[r].conflictBlockIndex !== undefined)
      continue;

    // Collect consecutive untagged non-line rows
    const start = r;
    while (r < rows.length && rows[r].kind !== "line") r++;

    // Find surrounding line rows
    const prevLine =
      start > 0 && rows[start - 1].kind === "line" ? rows[start - 1] : null;
    const nextLine =
      r < rows.length && rows[r].kind === "line" ? rows[r] : null;

    const prevBlock = prevLine?.conflictBlockIndex;
    const nextBlock = nextLine?.conflictBlockIndex;

    let tagWith: number | undefined;

    if (
      prevBlock !== undefined &&
      nextBlock !== undefined &&
      prevBlock === nextBlock
    ) {
      // Between two lines of the same block
      tagWith = prevBlock;
    } else if (prevBlock !== undefined && nextBlock === undefined) {
      // After last block line — tag if next line is first context line after block
      if (
        nextLine &&
        "lineNumber" in nextLine &&
        nextLine.lineNumber === (rangeEnd[prevBlock] ?? -1) + 1
      ) {
        tagWith = prevBlock;
      }
    } else if (prevBlock === undefined && nextBlock !== undefined) {
      // Before first block line — leading deletes belong to the block
      tagWith = nextBlock;
    }

    if (tagWith !== undefined) {
      for (let j = start; j < r; j++) {
        rows[j].conflictBlockIndex = tagWith;
      }
    }
  }
}

// Finds where a context sequence starts in the base, searching from a given position.
// Returns the index where the context starts (i.e. the end of the preceding block region).
function findContextInBase(
  baseLines: string[],
  contextAfter: string[],
  searchFrom: number
): number {
  if (contextAfter.length === 0) return baseLines.length;

  const matchCount = Math.min(contextAfter.length, 3);
  const head = contextAfter.slice(0, matchCount);

  for (let i = searchFrom; i <= baseLines.length - matchCount; i++) {
    if (head.every((line, j) => baseLines[i + j] === line)) {
      return i;
    }
  }

  for (let i = searchFrom; i < baseLines.length; i++) {
    if (baseLines[i] === contextAfter[0]) {
      return i;
    }
  }

  return baseLines.length;
}

// Finds each conflict block's baseLines in the actual base file content
// by sequential search, rather than relying on context line counts (which
// can differ when non-conflicting changes exist outside conflict regions).
function computeBaseBlockRanges(
  mappedBlocks: MappedConflictBlock[],
  baseContent: string
): { start: number; end: number; blockIndex: number }[] {
  if (mappedBlocks.length === 0) return [];

  const baseLines = baseContent.split("\n");
  const ranges: { start: number; end: number; blockIndex: number }[] = [];
  let searchStart = 0;

  for (const block of mappedBlocks) {
    if (!block.lineRange || block.baseLines.length === 0) continue;

    const range = findSequenceInLines(baseLines, block.baseLines, searchStart);
    if (range) {
      ranges.push({
        start: range.start + 1,
        end: range.end + 1,
        blockIndex: block.blockIndex,
      });
      searchStart = range.end + 1;
    }
  }

  return ranges;
}

function findSequenceInLines(
  haystack: string[],
  needle: string[],
  startFrom: number
): { start: number; end: number } | null {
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

// Produces base rows aligned with the already-aligned ours/theirs arrays.
// Context and modification rows advance the base cursor; addition rows on
// either side produce spacers; conflict blocks are equalized so all three
// panels have the same row count per block (shorter sides get spacers).
function alignBaseRows(
  baseRows: RowItem[],
  alignedOurs: RowItem[],
  alignedTheirs: RowItem[]
): { base: RowItem[]; ours: RowItem[]; theirs: RowItem[] } {
  const base: RowItem[] = [];
  const ours: RowItem[] = [];
  const theirs: RowItem[] = [];

  const nonBlockRows: RowItem[] = [];
  const blockRows: Record<number, RowItem[]> = {};

  for (const row of baseRows) {
    if (row.conflictBlockIndex !== undefined) {
      if (!blockRows[row.conflictBlockIndex]) {
        blockRows[row.conflictBlockIndex] = [];
      }
      blockRows[row.conflictBlockIndex].push(row);
    } else {
      nonBlockRows.push(row);
    }
  }

  let nonBlockCursor = 0;
  let i = 0;

  while (i < alignedOurs.length) {
    const oRow = alignedOurs[i];
    const tRow = alignedTheirs[i];

    const blockIdx = oRow.conflictBlockIndex ?? tRow.conflictBlockIndex;

    if (blockIdx !== undefined) {
      let blockCount = 0;
      while (
        i + blockCount < alignedOurs.length &&
        (alignedOurs[i + blockCount].conflictBlockIndex === blockIdx ||
          alignedTheirs[i + blockCount].conflictBlockIndex === blockIdx)
      ) {
        blockCount++;
      }

      const bRows = blockRows[blockIdx] || [];
      const maxSize = Math.max(blockCount, bRows.length);

      // Copy ours/theirs block rows, then pad if base is taller
      for (let j = 0; j < blockCount; j++) {
        ours.push(alignedOurs[i + j]);
        theirs.push(alignedTheirs[i + j]);
      }
      for (let j = blockCount; j < maxSize; j++) {
        ours.push({
          kind: "spacer",
          hast: bRows[j].hast,
          conflictBlockIndex: blockIdx,
          isBlockPadding: true,
        });
        theirs.push({
          kind: "spacer",
          hast: bRows[j].hast,
          conflictBlockIndex: blockIdx,
          isBlockPadding: true,
        });
      }

      // Copy base block rows, then pad if ours/theirs is taller
      for (const row of bRows) {
        base.push(row);
      }
      for (let j = bRows.length; j < maxSize; j++) {
        base.push({
          kind: "spacer",
          hast: alignedOurs[i + j].hast,
          conflictBlockIndex: blockIdx,
          isBlockPadding: true,
        });
      }

      i += blockCount;
      continue;
    }

    ours.push(oRow);
    theirs.push(tRow);

    // Addition on either side means base doesn't have this line
    const oIsAddition = oRow.kind === "line" && oRow.isAddition;
    const tIsAddition = tRow.kind === "line" && tRow.isAddition;

    if (oIsAddition || tIsAddition) {
      base.push({ kind: "spacer", hast: oRow.hast });
    } else if (nonBlockCursor < nonBlockRows.length) {
      base.push(nonBlockRows[nonBlockCursor++]);
    } else {
      base.push({ kind: "spacer", hast: oRow.hast });
    }

    i++;
  }

  return { base, ours, theirs };
}
