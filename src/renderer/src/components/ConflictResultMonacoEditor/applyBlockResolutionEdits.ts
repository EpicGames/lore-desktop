// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { blockLinesToEditText } from "./blockLinesToEditText";
import { getBlockLines } from "./monacoEditorConfig";

import type { BlockResolutions, ConflictBlock } from "@shared/conflicts";
import type * as monaco from "monaco-editor";

export interface ApplyBlockResolutionEditsParams {
  editor: monaco.editor.IStandaloneCodeEditor;
  monacoInstance: typeof monaco;
  trackedRanges: { blockIndex: number; rangeId: string }[];
  conflictBlocks: ConflictBlock[];
  prevResolutions: BlockResolutions | null | undefined;
  blockResolutions: BlockResolutions | null;
  manuallyEditedBlocks: Record<number, true>;
}

// Applies each changed block's resolution as its own executeEdits call rather
// than batching all changed blocks into one call. Two adjacent blocks can
// normalize to the same line (e.g. an accepted side with zero lines and no
// separating context), so a batched call can receive overlapping ranges and
// Monaco throws "Overlapping ranges are not allowed!", crashing the editor.
// Applying one edit at a time can never produce that overlap.
export function applyBlockResolutionEdits({
  editor,
  monacoInstance,
  trackedRanges,
  conflictBlocks,
  prevResolutions,
  blockResolutions,
  manuallyEditedBlocks,
}: ApplyBlockResolutionEditsParams): boolean {
  const model = editor.getModel();
  if (!model) return false;

  const blockByIndex: Record<number, ConflictBlock> = {};
  for (const b of conflictBlocks) blockByIndex[b.blockIndex] = b;

  let didEdit = false;

  for (const tr of trackedRanges) {
    if (manuallyEditedBlocks[tr.blockIndex]) continue;

    const oldChoice = prevResolutions?.[tr.blockIndex];
    const newChoice = blockResolutions?.[tr.blockIndex];
    if (oldChoice === newChoice) continue;

    const block = blockByIndex[tr.blockIndex];
    if (!block) continue;

    const range = model.getDecorationRange(tr.rangeId);
    if (!range) continue;

    const newLines = newChoice
      ? getBlockLines(block, newChoice)
      : block.baseLines;

    // Monaco appends consecutive executeEdits into whichever undo element is
    // still open, so the per-block edits below already collapse into a single
    // Ctrl+Z. Closing the open element first stops them from also absorbing
    // the user's preceding typing; the matching close after the loop keeps a
    // later edit from being appended onto the resolution.
    if (!didEdit) model.pushStackElement();

    editor.executeEdits("conflict-resolution", [
      {
        range: new monacoInstance.Range(
          range.startLineNumber,
          1,
          range.endLineNumber,
          model.getLineMaxColumn(range.endLineNumber)
        ),
        text: blockLinesToEditText(newLines),
      },
    ]);
    didEdit = true;
  }

  if (didEdit) model.pushStackElement();

  return didEdit;
}
