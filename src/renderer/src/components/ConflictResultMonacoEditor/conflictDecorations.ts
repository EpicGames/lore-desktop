// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BlockResolutionChoice, resolutionLabelKeys } from "@shared/conflicts";

import { decorationClassNames } from "./monacoTheme";

import type { ResultBlockRange } from "@renderer/utils/buildMergedResult";
import type { BlockResolutions } from "@shared/conflicts";
import type * as monaco from "monaco-editor";

export interface BlockLineData {
  blockIndex: number;
  currentLines: string[];
  baseLines: string[];
}

// Computes which indices in currentLines are "unchanged" relative to baseLines
// using LCS. Lines matched by LCS are considered unchanged (same content, possibly
// at a different position due to insertions/deletions around them).
function computeUnchangedIndices(
  currentLines: string[],
  baseLines: string[]
): Set<number> {
  const m = currentLines.length;
  const n = baseLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0)
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (currentLines[i - 1] === baseLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  const unchanged = new Set<number>();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (currentLines[i - 1] === baseLines[j - 1]) {
      unchanged.add(i - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }
  return unchanged;
}

function addPerLineDecorations(
  decorations: monaco.editor.IModelDeltaDecoration[],
  startLine: number,
  currentLines: string[],
  baseLines: string[]
): void {
  const unchanged = computeUnchangedIndices(currentLines, baseLines);
  for (let i = 0; i < currentLines.length; i++) {
    if (unchanged.has(i)) continue;

    const lineNumber = startLine + i;
    decorations.push({
      range: {
        startLineNumber: lineNumber,
        startColumn: 1,
        endLineNumber: lineNumber,
        endColumn: Number.MAX_SAFE_INTEGER,
      },
      options: {
        isWholeLine: true,
        className: decorationClassNames.insertLineBackground,
        marginClassName: decorationClassNames.insertLineGutter,
        stickiness: 1, // NeverGrowsWhenTypingAtEdges
      },
    });
  }
}

export function buildBlockDecorations(
  blockRanges: ResultBlockRange[],
  blockResolutions: BlockResolutions | null,
  manuallyEditedBlocks: Record<number, true>,
  blockLineData: BlockLineData[]
): monaco.editor.IModelDeltaDecoration[] {
  const decorations: monaco.editor.IModelDeltaDecoration[] = [];
  const lineDataByBlock: Record<number, BlockLineData> = {};
  for (const ld of blockLineData) {
    lineDataByBlock[ld.blockIndex] = ld;
  }

  for (const range of blockRanges) {
    const choice = blockResolutions?.[range.blockIndex];
    const isManual = manuallyEditedBlocks[range.blockIndex];
    const startLine = range.startLine;
    const endLine = Math.max(range.startLine, range.endLine);
    const ld = lineDataByBlock[range.blockIndex];

    if (isManual) {
      // Manually edited — per-line green for lines differing from base
      if (ld) {
        addPerLineDecorations(
          decorations,
          startLine,
          ld.currentLines,
          ld.baseLines
        );
      }
      continue;
    }

    if (!choice || choice === BlockResolutionChoice.IGNORE) {
      // Unresolved or ignored — red outline + per-line green for changed lines
      decorations.push({
        range: {
          startLineNumber: startLine,
          startColumn: 1,
          endLineNumber: endLine,
          endColumn: Number.MAX_SAFE_INTEGER,
        },
        options: {
          isWholeLine: true,
          blockClassName: decorationClassNames.unresolvedBlock,
          marginClassName: decorationClassNames.unresolvedBlockLine,
          stickiness: 1, // NeverGrowsWhenTypingAtEdges
        },
      });
      if (ld && !choice && ld.baseLines.length > 0) {
        addPerLineDecorations(
          decorations,
          startLine,
          ld.currentLines,
          ld.baseLines
        );
      }
    } else {
      // Resolved — per-line green for lines differing from base
      if (ld) {
        addPerLineDecorations(
          decorations,
          startLine,
          ld.currentLines,
          ld.baseLines
        );
      }
    }
  }

  return decorations;
}

export interface ViewZoneConfig {
  blockIndex: number;
  afterLineNumber: number;
  labelKey: string;
}

export function buildViewZoneConfigs(
  blockRanges: ResultBlockRange[],
  blockResolutions: BlockResolutions | null,
  manuallyEditedBlocks: Record<number, true>
): ViewZoneConfig[] {
  return blockRanges.map((range) => {
    const choice = blockResolutions?.[range.blockIndex];
    const isManual = manuallyEditedBlocks[range.blockIndex];

    let labelKey: string;
    if (isManual) {
      labelKey = "conflicts.resolution.manuallyResolved";
    } else if (choice) {
      labelKey = resolutionLabelKeys[choice];
    } else {
      labelKey = "conflicts.resolution.unresolved";
    }

    return {
      blockIndex: range.blockIndex,
      afterLineNumber: range.startLine - 1,
      labelKey,
    };
  });
}
