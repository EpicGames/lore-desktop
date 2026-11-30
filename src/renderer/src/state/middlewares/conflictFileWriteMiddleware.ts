// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import { decodeWithBom } from "@renderer/utils/decodeWithBom";
import { parseConflictMarkers } from "@renderer/utils/parseConflictMarkers";
import {
  BlockResolutionChoice,
  ConflictResolutionSide,
} from "@shared/conflicts";

import { conflictFileSaveFailedAlert } from "../conflictFileSaveFailedAlert";
import { fileTreeSelectedPathSelector } from "../selectors/fileTreeSelectedPathSelector";
import {
  MINE_SUFFIX,
  THEIRS_SUFFIX,
} from "../selectors/lastLoadedRepositoryFileTreeSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { manuallyEditedBlocksSelector } from "../selectors/manuallyEditedBlocksSelector";
import { selectedFileConflictMergedResultSelector } from "../selectors/selectedFileConflictMergedResultSelector";
import {
  clearConflictEditedContent,
  setAllBlockConflictResolutions,
  setAllBlockConflictResolutionsForFiles,
  setBlockConflictResolution,
  setConflictResolution,
  setConflictResolutions,
  setConflictResultFileSize,
} from "../slices/submitFlowSlice";

import type { AppDispatch, RootState } from "../store";

const blockChoiceFor = (resolution: ConflictResolutionSide) =>
  resolution === ConflictResolutionSide.OURS
    ? BlockResolutionChoice.ACCEPT_CURRENT
    : BlockResolutionChoice.ACCEPT_INCOMING;

// Writes the chosen side of one text conflict to disk. Returns the file's
// conflict block count when its block-level state should follow, else null.
function writeResolvedSide(
  storeApi: MiddlewareAPI<AppDispatch, RootState>,
  repositoryId: string,
  filePath: string,
  resolution: ConflictResolutionSide
): number | null {
  // MANUAL is resolved at block level — its content is already on disk.
  if (
    resolution === ConflictResolutionSide.INDETERMINATE ||
    resolution === ConflictResolutionSide.MANUAL
  ) {
    return null;
  }

  const state = storeApi.getState();
  const repository = lastLoadedRepositorySelector(state);
  if (!repository) return null;

  const hashId = repository.statusRevision.revisionLocal;
  const filesBucket = state.filesTree.files[hashId];
  if (!filesBucket) return null;

  // Binary conflicts resolve from lore's mine/theirs revisions at commit;
  // writing the working file via the text path here would corrupt the binary.
  if (filesBucket[`/${filePath}`]?.file.isBinary) return null;

  const suffix =
    resolution === ConflictResolutionSide.OURS ? MINE_SUFFIX : THEIRS_SUFFIX;
  const contentFile = filesBucket[`/${filePath}${suffix}`];
  // A side over the preview limit loads as binary with empty content;
  // writing it would empty the working file. Commit resolves it from
  // lore's revision instead.
  if (!contentFile || contentFile.file.isBinary) return null;

  const content = decodeWithBom(contentFile.file.content);

  // On success, record the written byte size so the result file
  // size can be read from state without re-encoding.
  window.api
    .saveRepositoryFile(filePath, content)
    .then((size) => {
      storeApi.dispatch(
        setConflictResultFileSize({ repositoryId, filePath, size })
      );
    })
    .catch(() => {
      storeApi.dispatch(conflictFileSaveFailedAlert(filePath));
    });

  // Prefer conflictOriginalContents (the content before any edits) for
  // accurate block counting, falling back to the current file in filesTree.
  const originalContent =
    state.submitFlow.conflictOriginalContents?.[repositoryId]?.[filePath];
  const mainFile = filesBucket[`/${filePath}`];
  const mainContent =
    originalContent ?? (mainFile ? decodeWithBom(mainFile.file.content) : null);
  if (!mainContent) return null;

  const totalBlocks = parseConflictMarkers(mainContent).length;
  return totalBlocks > 0 ? totalBlocks : null;
}

export const conflictFileWriteMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    next(unknownAction);

    const action = unknownAction as { type: string; payload: unknown };

    // Handle file-level resolution (OURS/THEIRS): write mine/theirs content to disk
    // and sync block-level state so the editor result panel updates.
    if (setConflictResolution.match(action)) {
      const { filePath, repositoryId, resolution } = action.payload;
      const totalBlocks = writeResolvedSide(
        storeApi,
        repositoryId,
        filePath,
        resolution
      );
      if (totalBlocks) {
        storeApi.dispatch(
          setAllBlockConflictResolutions({
            repositoryId,
            filePath,
            choice: blockChoiceFor(resolution),
            totalBlocks,
          })
        );
      }
      return;
    }

    // Same per-file disk writes; the block-level state lands in one dispatch.
    if (setConflictResolutions.match(action)) {
      const { filePaths, repositoryId, resolution } = action.payload;
      const files: { filePath: string; totalBlocks: number }[] = [];
      for (const filePath of filePaths) {
        const totalBlocks = writeResolvedSide(
          storeApi,
          repositoryId,
          filePath,
          resolution
        );
        if (totalBlocks) files.push({ filePath, totalBlocks });
      }
      if (files.length > 0) {
        storeApi.dispatch(
          setAllBlockConflictResolutionsForFiles({
            repositoryId,
            choice: blockChoiceFor(resolution),
            files,
          })
        );
      }
      return;
    }

    if (
      !setBlockConflictResolution.match(action) &&
      !setAllBlockConflictResolutions.match(action) &&
      !setAllBlockConflictResolutionsForFiles.match(action)
    ) {
      return;
    }

    const state = storeApi.getState();
    let filePath: string;

    // Guard: for bulk resolves, non-current files are already written to disk
    // by the file-level handlers above. Skip to avoid writing the current
    // file's merged content to a different file's path.
    if (setAllBlockConflictResolutionsForFiles.match(action)) {
      const selectedPath = fileTreeSelectedPathSelector(state);
      const selected = action.payload.files.find(
        (file) => `/${file.filePath}` === selectedPath
      );
      if (!selected) return;
      filePath = selected.filePath;
    } else {
      filePath = action.payload.filePath;
      if (setAllBlockConflictResolutions.match(action)) {
        const selectedPath = fileTreeSelectedPathSelector(state);
        if (selectedPath !== `/${filePath}`) return;
      }
    }

    // When any block has been manually edited, the Monaco editor handles
    // all disk writes (it applies targeted edits and saves the full content
    // including manual changes). The selector-based content here would be
    // stale because it doesn't include manual edits.
    const manualEdits = manuallyEditedBlocksSelector(state);
    if (Object.keys(manualEdits).length > 0) return;

    const mergedResult = selectedFileConflictMergedResultSelector(state);

    if (mergedResult) {
      const loadedRepo =
        state.repositories.list[state.repositories.lastLoadedRepositoryHash];
      const repositoryId = loadedRepo?.id;

      // The middleware is writing selector-derived content to disk,
      // so any previously cached manual edits are now stale.
      if (repositoryId) {
        storeApi.dispatch(
          clearConflictEditedContent({ repositoryId, filePath })
        );
      }

      // On success, record the written byte size so the result file
      // size can be read from state without re-encoding.
      window.api
        .saveRepositoryFile(filePath, mergedResult.diskContent)
        .then((size) => {
          if (!repositoryId) return;
          storeApi.dispatch(
            setConflictResultFileSize({ repositoryId, filePath, size })
          );
        })
        .catch(() => {
          storeApi.dispatch(conflictFileSaveFailedAlert(filePath));
        });
    }
  };
};
