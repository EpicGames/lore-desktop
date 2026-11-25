// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector, lruMemoize } from "@reduxjs/toolkit";
import { buildMergedResult } from "@renderer/utils/buildMergedResult";
import { diffBaseToTarget } from "@renderer/utils/patchUtils";
import config from "@shared/config";
import { ConflictResolutionSide } from "@shared/conflicts";

import { blockConflictResolutionSelector } from "./blockConflictResolutionSelector";
import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { buildRowsFromParsedDiff } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositorySelector,
} from "./lastLoadedRepositorySelector";
import { selectedFileConflictResolvedRowsSelector } from "./selectedFileConflictResolvedRowsSelector";

import type { RowItem } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";
import type { RootState } from "../store";
import type { ResultBlockRange } from "@renderer/utils/buildMergedResult";
import type { Change } from "@renderer/utils/highlight/gitDiffParse";

export type ConflictMergedResult = {
  rows: RowItem[];
  rowsCount: number;
  content: string;
  diskContent: string;
  isFullyResolved: boolean;
  resultBlockRanges: ResultBlockRange[];
};

export const selectedFileConflictMergedResultSelector = createSelector(
  [
    selectedFileConflictResolvedRowsSelector,
    blockConflictResolutionSelector,
    fileTreeSelectedPathSelector,
    lastLoadedRepositoryIdSelector,
    (state: RootState) => state.submitFlow.conflictResolutions,
  ],
  (
    conflictData,
    blockResolutions,
    filePath,
    repositoryId,
    conflictResolutions
  ): ConflictMergedResult | null => {
    if (!conflictData) return null;

    const {
      conflictBlocks,
      base,
      ours,
      theirs,
      isCurrentFileDeleted,
      isIncomingFileDeleted,
    } = conflictData;
    const path = filePath || "";
    const resolutions = blockResolutions ?? {};

    // Delete/modify conflicts have no blocks; the result is a whole-file choice:
    // incoming when accepted, otherwise the current side (the branch default).
    const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
    const wholeFileResolution =
      conflictResolutions[repositoryId ?? ""]?.[normalizedPath];
    const isDeleteModifyResult = isCurrentFileDeleted || isIncomingFileDeleted;

    let content: string;
    let diskContent: string;
    let isFullyResolved: boolean;
    let resultBlockRanges: ResultBlockRange[];
    let baseLineForResult: (number | null)[];

    if (isDeleteModifyResult) {
      content =
        wholeFileResolution === ConflictResolutionSide.THEIRS
          ? theirs.content
          : ours.content;
      diskContent = content;
      isFullyResolved = true;
      resultBlockRanges = [];
      baseLineForResult = [];
    } else {
      ({
        content,
        diskContent,
        isFullyResolved,
        resultBlockRanges,
        baseLineForResult,
      } = buildMergedResult({
        conflictBlocks,
        blockResolutions: resolutions,
        baseContent: base.content,
      }));
    }

    // Diff handles character-level highlights (inline green/red spans)
    // and syntax highlighting. When the structural base mapping is valid,
    // line-level isInsert is overridden below to avoid diff alignment
    // issues with identical lines (e.g. empty lines).
    let parsedDiff: Change[] | null = null;
    try {
      const diff = diffBaseToTarget(path, base.content, content);
      if (diff.length > 0) parsedDiff = diff;
    } catch {
      // Syntax highlight only
    }

    const resultRows = buildRowsFromParsedDiff({ path, content, parsedDiff });

    // Whole-file result has no base mapping — rely on the diff for highlights.
    if (!isDeleteModifyResult) {
      // Normalize ranges: for empty blocks (endLine < startLine), the effective
      // range is [startLine, startLine] to match a single line.
      const effectiveRanges = resultBlockRanges.map((range) => ({
        start: range.startLine,
        end: Math.max(range.startLine, range.endLine),
        blockIndex: range.blockIndex,
      }));

      const baseLines = base.content.split("\n");
      const resultContentLines = content.split("\n");

      let rangeIdx = 0;
      for (const row of resultRows.rows) {
        if (row.kind !== "line") continue;

        while (
          rangeIdx < effectiveRanges.length &&
          row.lineNumber > effectiveRanges[rangeIdx].end
        ) {
          rangeIdx++;
        }
        if (
          rangeIdx < effectiveRanges.length &&
          row.lineNumber >= effectiveRanges[rangeIdx].start
        ) {
          row.conflictBlockIndex = effectiveRanges[rangeIdx].blockIndex;
        }

        const idx = row.lineNumber - 1;
        const baseLn = baseLineForResult[idx];
        if (baseLn === null || baseLn === undefined) {
          row.isInsert = true;
        } else {
          row.isInsert =
            baseLn >= baseLines.length ||
            resultContentLines[idx] !== baseLines[baseLn];
        }
      }
    }

    // Backward pass: deleted rows inherit blockIndex from next line row
    let nextLineBlockIdx: number | undefined;
    for (let i = resultRows.rows.length - 1; i >= 0; i--) {
      const row = resultRows.rows[i];
      if (row.kind === "line") {
        nextLineBlockIdx = row.conflictBlockIndex;
      } else if (row.kind === "deleted") {
        row.conflictBlockIndex = nextLineBlockIdx;
      }
    }

    return {
      ...resultRows,
      content,
      diskContent,
      isFullyResolved,
      resultBlockRanges,
    };
  },
  {
    memoize: lruMemoize,
    memoizeOptions: { maxSize: config.highlightedFilesCache },
  }
);

// Returns the last content saved by Monaco during manual edits, if any.
// Used to restore user edits on remount instead of the selector-derived
// merged result which loses free-form typing.
export const conflictEditedContentSelector = createSelector(
  [
    (state: RootState) => state.submitFlow.conflictEditedContents,
    lastLoadedRepositorySelector,
    fileTreeSelectedPathSelector,
  ],
  (editedContents, repository, filePath): string | undefined => {
    if (!repository || !filePath) return undefined;
    const key = filePath.startsWith("/") ? filePath.slice(1) : filePath;
    return editedContents[repository.id]?.[key];
  }
);
