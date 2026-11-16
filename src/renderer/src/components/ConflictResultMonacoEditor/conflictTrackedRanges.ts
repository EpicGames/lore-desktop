// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ResultBlockRange } from "@renderer/utils/buildMergedResult";
import type * as monaco from "monaco-editor";

export interface TrackedRangeResult {
  trackedRanges: { blockIndex: number; rangeId: string }[];
  insertIds: string[];
  deletedIds: string[];
  deletedContent: Record<string, string>;
}

export function createTrackedRanges(
  editor: monaco.editor.IStandaloneCodeEditor,
  monacoInstance: typeof monaco,
  ranges: ResultBlockRange[],
  insertLines: number[],
  deletedLines: number[],
  oldTrackedRanges: { blockIndex: number; rangeId: string }[],
  oldInsertIds: string[],
  oldDeletedIds: string[]
): TrackedRangeResult | undefined {
  const model = editor.getModel();
  if (!model) return undefined;

  // Remove old tracked ranges
  for (const tr of oldTrackedRanges) {
    model.deltaDecorations([tr.rangeId], []);
  }
  if (oldInsertIds.length > 0) {
    model.deltaDecorations(oldInsertIds, []);
  }
  if (oldDeletedIds.length > 0) {
    model.deltaDecorations(oldDeletedIds, []);
  }

  const trackedRanges: { blockIndex: number; rangeId: string }[] = [];
  for (const range of ranges) {
    const startLine = range.startLine;
    const endLine = Math.max(range.startLine, range.endLine);
    const [id] = model.deltaDecorations(
      [],
      [
        {
          range: new monacoInstance.Range(
            startLine,
            1,
            endLine,
            Number.MAX_SAFE_INTEGER
          ),
          options: {
            stickiness:
              monacoInstance.editor.TrackedRangeStickiness
                .AlwaysGrowsWhenTypingAtEdges,
          },
        },
      ]
    );
    trackedRanges.push({ blockIndex: range.blockIndex, rangeId: id });
  }

  // Track non-conflict insert lines so their positions auto-adjust on edits
  const insertIds: string[] = [];
  for (const ln of insertLines) {
    const [id] = model.deltaDecorations(
      [],
      [
        {
          range: new monacoInstance.Range(ln, 1, ln, Number.MAX_SAFE_INTEGER),
          options: {
            stickiness:
              monacoInstance.editor.TrackedRangeStickiness
                .NeverGrowsWhenTypingAtEdges,
          },
        },
      ]
    );
    insertIds.push(id);
  }

  // Track non-conflict deleted lines (same mechanism as inserts)
  const deletedIds: string[] = [];
  const deletedContent: Record<string, string> = {};
  for (const ln of deletedLines) {
    const [id] = model.deltaDecorations(
      [],
      [
        {
          range: new monacoInstance.Range(ln, 1, ln, Number.MAX_SAFE_INTEGER),
          options: {
            stickiness:
              monacoInstance.editor.TrackedRangeStickiness
                .NeverGrowsWhenTypingAtEdges,
          },
        },
      ]
    );
    deletedIds.push(id);
    deletedContent[id] = model.getLineContent(ln);
  }

  return { trackedRanges, insertIds, deletedIds, deletedContent };
}
