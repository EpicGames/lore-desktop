// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type * as monaco from "monaco-editor";

// Placeholders only give unresolved purely-additive blocks a trackable line
// (see buildMergedResult); a block the user typed into is real content.
export function findPlaceholderLineNumbers(
  model: Pick<
    monaco.editor.ITextModel,
    "getDecorationRange" | "getLineContent"
  >,
  trackedRanges: { blockIndex: number; rangeId: string }[],
  placeholderBlocks: Record<number, true>,
  manuallyEditedBlocks: Record<number, true>
): number[] {
  const lines: number[] = [];
  for (const tr of trackedRanges) {
    if (!placeholderBlocks[tr.blockIndex]) continue;
    if (manuallyEditedBlocks[tr.blockIndex]) continue;
    const range = model.getDecorationRange(tr.rangeId);
    if (!range || range.startLineNumber !== range.endLineNumber) continue;
    if (model.getLineContent(range.startLineNumber) !== "") continue;
    lines.push(range.startLineNumber);
  }
  return lines;
}
