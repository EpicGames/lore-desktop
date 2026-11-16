// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitPendingSave } from "@renderer/state/pendingSaveRegistry";
import { decodeWithBom } from "@renderer/utils/decodeWithBom";
import { parseConflictMarkers } from "@renderer/utils/parseConflictMarkers";
import {
  BlockResolutionChoice,
  ConflictResolutionSide,
} from "@shared/conflicts";

import {
  clearConflictEditedContent,
  setBlockConflictResolution,
  setConflictOriginalContent,
  setConflictResolution,
} from "../slices/submitFlowSlice";

import type { RootState } from "../store";
import type { ConflictBlock } from "@shared/conflicts";

interface MarkFileAsResolvedArgs {
  repositoryId: string;
  filePath: string;
}

// Search `diskLines` for a contiguous run of lines matching `needle`.
// Returns the 0-based start index, or -1 if not found.
function findLinesIn(
  diskLines: string[],
  needle: string[],
  startFrom = 0
): number {
  if (needle.length === 0) return -1;
  const limit = diskLines.length - needle.length;
  outer: for (let i = startFrom; i <= limit; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (diskLines[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

// Build the full conflict marker block for a single `ConflictBlock`,
// using the same marker format that `parseConflictMarkers` expects.
function buildMarkerLines(block: ConflictBlock): string[] {
  return [
    "<<<<<<< ours",
    ...block.oursLines,
    "||||||| base",
    ...block.baseLines,
    "=======",
    ...block.theirsLines,
    ">>>>>>> theirs",
  ];
}

// Marks a conflicting file as resolved by reloading the actual file from
// disk, re-parsing conflict markers from the latest content, and setting
// all unresolved (and non-manually-edited) blocks to IGNORE (base content).
//
// Reloading from disk ensures we pick up any manual edits the user made
// in the Monaco result editor (line additions/removals that shift block
// positions).  Updating `conflictOriginalContents` causes the selector
// chain to recompute block ranges from the fresh content.
//
// When the disk file has no conflict markers (e.g. middleware already
// wrote merged content and the user edited externally), we reconstruct
// a marker-containing version by finding each cached block's base text
// in the disk content and re-injecting markers around it.  Blocks whose
// base text can no longer be found are treated as externally resolved.
//
// The existing middleware pipeline handles the rest:
// - `conflictFileWriteMiddleware` writes merged content to disk
// - `selectedFileConflictMergedResultSelector` recomputes the result
// - Monaco updates via prop changes
export const markFileAsResolved = createAsyncThunk<
  void,
  MarkFileAsResolvedArgs,
  { state: RootState }
>(
  "submitFlow/markFileAsResolved",
  async ({ repositoryId, filePath }, { dispatch, getState }) => {
    const state = getState();

    const cachedContent =
      state.submitFlow.conflictOriginalContents[repositoryId]?.[filePath];
    if (cachedContent === undefined) {
      // A current-deleted conflict is initialised without backed-up content,
      // so there is nothing to reload or re-parse — but it still has to be
      // recorded as resolved, or the Result panel keeps rendering it stale.
      if (state.submitFlow.conflictInitialized[repositoryId]?.[filePath]) {
        dispatch(
          setConflictResolution({
            repositoryId,
            filePath,
            resolution: ConflictResolutionSide.MANUAL,
          })
        );
      }
      // Otherwise the conflict view hasn't been initialised for this file yet.
      return;
    }

    // Ensure any debounced Monaco save has landed before reading —
    // otherwise we may read stale content and lose the user's edits.
    await awaitPendingSave(filePath);

    // Reload the actual file from disk to pick up any manual edits the
    // user made (e.g. adding lines before a conflict block).
    const repoFile = await window.api.loadRepositoryFile(filePath);
    const diskContent = repoFile.byteLength
      ? decodeWithBom(repoFile.content)
      : "";

    let contentForSelectors = diskContent;
    let conflictBlocks = parseConflictMarkers(diskContent);

    if (conflictBlocks.length === 0) {
      // No markers on disk — middleware already wrote merged content,
      // or the user manually removed all markers.  Reconstruct a
      // marker-containing version by finding each cached block's base
      // text in the disk content and re-injecting markers.
      const cachedBlocks = parseConflictMarkers(cachedContent);

      if (cachedBlocks.length === 0) {
        // Even the cache has no markers — nothing to reconstruct.
        dispatch(
          setConflictResolution({
            repositoryId,
            filePath,
            resolution: ConflictResolutionSide.MANUAL,
          })
        );
        return;
      }

      // Walk the disk lines, replacing each block's resolved/base text
      // with the full conflict markers.  For each block we try the text
      // that was actually written to disk (determined by the current
      // resolution choice), falling back to base lines.
      const existingChoices =
        state.submitFlow.blockConflictResolutions[repositoryId]?.[filePath]
          ?.choices;

      const diskLines = diskContent.split("\n");
      const found: {
        start: number;
        matchLen: number;
        block: ConflictBlock;
      }[] = [];

      // Track where the next search should start so two blocks with
      // identical content don't resolve to the same disk position.
      let searchFrom = 0;

      for (const block of cachedBlocks) {
        const choice = existingChoices?.[block.blockIndex];
        // Build candidate needle arrays in priority order: the resolved
        // text first (most likely on disk), then base lines as fallback.
        const candidates: string[][] = [];
        if (choice === BlockResolutionChoice.ACCEPT_CURRENT) {
          candidates.push(block.oursLines);
        } else if (choice === BlockResolutionChoice.ACCEPT_INCOMING) {
          candidates.push(block.theirsLines);
        } else if (choice === BlockResolutionChoice.ACCEPT_BOTH) {
          candidates.push([...block.oursLines, ...block.theirsLines]);
        }
        // Always try base lines as fallback (IGNORE or unresolved)
        candidates.push(block.baseLines);

        let matched = false;
        for (const needle of candidates) {
          if (needle.length === 0) continue;
          const start = findLinesIn(diskLines, needle, searchFrom);
          if (start !== -1) {
            found.push({ start, matchLen: needle.length, block });
            searchFrom = start + needle.length;
            matched = true;
            break;
          }
        }
        if (!matched && block.baseLines.length === 0) {
          // Empty base lines — skip, can't locate this block on disk
        }
      }

      if (found.length === 0) {
        // None of the cached blocks' base text is present on disk —
        // everything was resolved externally.
        dispatch(
          setConflictResolution({
            repositoryId,
            filePath,
            resolution: ConflictResolutionSide.MANUAL,
          })
        );
        return;
      }

      // Sort by start descending so splice offsets stay valid.
      found.sort((a, b) => b.start - a.start);
      for (const { start, matchLen, block } of found) {
        diskLines.splice(start, matchLen, ...buildMarkerLines(block));
      }

      contentForSelectors = diskLines.join("\n");
      conflictBlocks = parseConflictMarkers(contentForSelectors);
    }

    // Update the cached original content with the (possibly
    // reconstructed) marker content so the selector chain
    // (parseConflictMarkers → buildMergedResult → rows/decorations)
    // recomputes from the latest state.
    dispatch(
      setConflictOriginalContent({
        repositoryId,
        filePath,
        content: contentForSelectors,
      })
    );

    // Original content was refreshed from disk — any cached manual
    // edits are now stale.
    dispatch(clearConflictEditedContent({ repositoryId, filePath }));

    // Re-read state after updating original content
    const freshState = getState();
    const existingResolutions =
      freshState.submitFlow.blockConflictResolutions[repositoryId]?.[filePath];
    const manualEdits =
      freshState.submitFlow.manuallyEditedBlocks[repositoryId]?.[filePath];

    // Set IGNORE for each block that has no resolution and wasn't
    // manually edited.  Already-resolved blocks keep their choices.
    for (const block of conflictBlocks) {
      const idx = block.blockIndex;
      const alreadyResolved = existingResolutions?.choices[idx] !== undefined;
      const manuallyEdited = manualEdits?.[idx];

      if (!alreadyResolved && !manuallyEdited) {
        dispatch(
          setBlockConflictResolution({
            repositoryId,
            filePath,
            blockIndex: idx,
            choice: BlockResolutionChoice.IGNORE,
            totalBlocks: conflictBlocks.length,
          })
        );
      }
    }

    // Mark the file as resolved so the button disables.
    dispatch(
      setConflictResolution({
        repositoryId,
        filePath,
        resolution: ConflictResolutionSide.MANUAL,
      })
    );
  }
);
