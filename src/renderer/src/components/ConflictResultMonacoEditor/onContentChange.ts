// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { BlockResolutions } from "@shared/conflicts";
import type * as monaco from "monaco-editor";

export interface ContentChangeRefs {
  isProgrammaticEdit: { current: boolean };
  nonConflictDeletedIds: { current: string[] };
  deletedLineContent: { current: Record<string, string> };
  deletedLineNumbers: { current: Set<number> };
  insertIdToLine: { current: Record<string, number> };
  nonConflictInsertIds: { current: string[] };
  trackedRanges: { current: { blockIndex: number; rangeId: string }[] };
  blockResolutions: { current: BlockResolutions | null };
  manuallyEditedBlocks: { current: Record<number, true> };
}

export interface ContentChangeCallbacks {
  onBlockManuallyEdited: (blockIndex: number) => void;
  onContentEdited: () => void;
  saveToFile: (editor: monaco.editor.IStandaloneCodeEditor) => void;
  updateDecorations: (
    editor: monaco.editor.IStandaloneCodeEditor,
    resolutions: BlockResolutions | null,
    manualEdits: Record<number, true>
  ) => void;
}

export function handleContentChange(
  e: monaco.editor.IModelContentChangedEvent,
  editor: monaco.editor.IStandaloneCodeEditor,
  monacoInstance: typeof monaco,
  refs: ContentChangeRefs,
  callbacks: ContentChangeCallbacks
): void {
  if (refs.isProgrammaticEdit.current) return;

  const model = editor.getModel();

  // Update deleted line positions from tracked decorations FIRST so that
  // downstream consumers (e.g. cut-prevention via addAction) always have
  // fresh positions, even when the early-return repair path fires below.
  if (model && refs.nonConflictDeletedIds.current.length > 0) {
    const updated = new Set<number>();
    for (const id of refs.nonConflictDeletedIds.current) {
      const range = model.getDecorationRange(id);
      if (range) updated.add(range.startLineNumber);
    }
    refs.deletedLineNumbers.current = updated;
  }

  // Protect deleted lines: restore any whose content was modified.
  if (model) {
    const repairs: monaco.editor.IIdentifiedSingleEditOperation[] = [];
    const repairedLines = new Set<number>();
    for (const id of refs.nonConflictDeletedIds.current) {
      const range = model.getDecorationRange(id);
      if (!range) continue;
      const lineNumber = range.startLineNumber;
      // After a multi-line cut, multiple deleted-line decorations can
      // collapse to the same line number.  Emitting duplicate ranges
      // would cause Monaco's applyEdits to throw "Overlapping ranges".
      if (repairedLines.has(lineNumber)) continue;
      const original = refs.deletedLineContent.current[id];
      if (original === undefined) continue;
      const current = model.getLineContent(lineNumber);
      if (current !== original) {
        repairedLines.add(lineNumber);
        repairs.push({
          range: {
            startLineNumber: lineNumber,
            startColumn: 1,
            endLineNumber: lineNumber,
            endColumn: model.getLineMaxColumn(lineNumber),
          },
          text: original,
        });
      }
    }
    if (repairs.length > 0) {
      refs.isProgrammaticEdit.current = true;
      try {
        editor.executeEdits("protect-deleted-lines", repairs);
      } finally {
        refs.isProgrammaticEdit.current = false;
      }
      // Content was fully restored - no actual change occurred, so skip
      // block-overlap detection, save, and decoration refresh.
      return;
    }
  }

  // Clean up insert decorations whose lines were fully removed.
  // `insertIdToLine` still holds pre-edit line numbers at this point,
  // so we can compare against the pre-edit change ranges.
  if (model && Object.keys(refs.insertIdToLine.current).length > 0) {
    const removedInsertIds: string[] = [];
    for (const [id, preEditLine] of Object.entries(
      refs.insertIdToLine.current
    )) {
      for (const change of e.changes) {
        const { startLineNumber, endLineNumber } = change.range;
        // The line is only removed when the change fully consumes it:
        // starts at or before column 1 of the line AND extends past it.
        const startsAtOrBefore =
          startLineNumber < preEditLine ||
          (startLineNumber === preEditLine && change.range.startColumn === 1);
        const extendsBeyond = endLineNumber > preEditLine;
        if (!startsAtOrBefore || !extendsBeyond) continue;
        const rangeSpan = endLineNumber - startLineNumber;
        const addedNewlines = (change.text.match(/\n/g) || []).length;
        if (addedNewlines < rangeSpan) {
          removedInsertIds.push(id);
          break;
        }
      }
    }

    if (removedInsertIds.length > 0) {
      const removeSet = new Set(removedInsertIds);
      refs.nonConflictInsertIds.current =
        refs.nonConflictInsertIds.current.filter((id) => !removeSet.has(id));
      model.deltaDecorations(removedInsertIds, []);
      for (const id of removedInsertIds) {
        delete refs.insertIdToLine.current[id];
      }
    }

    // Collapse tracked insert decorations that expanded to multiple
    // lines (e.g. after pressing Enter in the middle of an insert line)
    // and update surviving positions.
    for (let i = 0; i < refs.nonConflictInsertIds.current.length; i++) {
      const id = refs.nonConflictInsertIds.current[i];
      const range = model.getDecorationRange(id);
      if (!range) continue;

      if (range.startLineNumber !== range.endLineNumber) {
        const [newId] = model.deltaDecorations(
          [id],
          [
            {
              range: new monacoInstance.Range(
                range.startLineNumber,
                1,
                range.startLineNumber,
                model.getLineMaxColumn(range.startLineNumber)
              ),
              options: {
                stickiness:
                  monacoInstance.editor.TrackedRangeStickiness
                    .NeverGrowsWhenTypingAtEdges,
              },
            },
          ]
        );
        refs.nonConflictInsertIds.current[i] = newId;
        delete refs.insertIdToLine.current[id];
        refs.insertIdToLine.current[newId] = range.startLineNumber;
      } else {
        refs.insertIdToLine.current[id] = range.startLineNumber;
      }
    }
  }

  // User made a manual edit — determine which block(s) were affected.
  // change.range is in pre-edit coordinates while decoration ranges are
  // in post-edit coordinates.  Build an offset table so we can convert
  // block positions back to pre-edit coordinates for correct comparison.
  const sortedChanges = [...e.changes].sort(
    (a, b) => a.range.startLineNumber - b.range.startLineNumber
  );

  const lineOffsets: { fromPostLine: number; offset: number }[] = [];
  {
    let cumOffset = 0;
    for (const c of sortedChanges) {
      const oldBreaks = c.range.endLineNumber - c.range.startLineNumber;
      const newBreaks = (c.text.match(/\n/g) || []).length;
      cumOffset += newBreaks - oldBreaks;
      lineOffsets.push({
        fromPostLine: c.range.endLineNumber + cumOffset,
        offset: cumOffset,
      });
    }
  }

  const postToPreLine = (postLine: number): number => {
    let offset = 0;
    for (const lo of lineOffsets) {
      if (lo.fromPostLine <= postLine) offset = lo.offset;
      else break;
    }
    return postLine - offset;
  };

  for (const tr of refs.trackedRanges.current) {
    const range = model?.getDecorationRange(tr.rangeId);
    if (!range) continue;

    const preStart = postToPreLine(range.startLineNumber);
    const preEnd = postToPreLine(range.endLineNumber);

    for (const change of sortedChanges) {
      // When a change ends at column 1, it only consumed the preceding
      // newline — the content on endLineNumber itself was not modified.
      const effectiveEnd =
        change.range.endColumn === 1 &&
        change.range.endLineNumber > change.range.startLineNumber
          ? change.range.endLineNumber - 1
          : change.range.endLineNumber;

      if (change.range.startLineNumber <= preEnd && effectiveEnd >= preStart) {
        callbacks.onBlockManuallyEdited(tr.blockIndex);
        break;
      }
    }
  }

  // Notify parent that the user manually changed the content
  callbacks.onContentEdited();

  // Save to disk (stripping deleted lines) and refresh per-line decorations
  callbacks.saveToFile(editor);
  callbacks.updateDecorations(
    editor,
    refs.blockResolutions.current,
    refs.manuallyEditedBlocks.current
  );
}
