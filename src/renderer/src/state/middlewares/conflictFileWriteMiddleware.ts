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
  setBlockConflictResolution,
  setConflictResolution,
  setConflictResultFileSize,
} from "../slices/submitFlowSlice";

import type { AppDispatch, RootState } from "../store";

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
      // MANUAL is resolved at block level — its content is already on disk.
      if (
        resolution === ConflictResolutionSide.INDETERMINATE ||
        resolution === ConflictResolutionSide.MANUAL
      )
        return;

      const state = storeApi.getState();
      const repository = lastLoadedRepositorySelector(state);
      if (!repository) return;

      const hashId = repository.statusRevision.revisionLocal;
      const filesBucket = state.filesTree.files[hashId];
      if (!filesBucket) return;

      // Binary conflicts resolve from lore's mine/theirs revisions at commit;
      // writing the working file via the text path here would corrupt the binary.
      if (filesBucket[`/${filePath}`]?.file.isBinary) return;

      const suffix =
        resolution === ConflictResolutionSide.OURS
          ? MINE_SUFFIX
          : THEIRS_SUFFIX;
      const contentFile = filesBucket[`/${filePath}${suffix}`];
      if (!contentFile) return;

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

      // Update block-level state so the editor result panel reflects the change.
      // Prefer conflictOriginalContents (the content before any edits) for
      // accurate block counting, falling back to the current file in filesTree.
      const originalContent =
        state.submitFlow.conflictOriginalContents?.[repositoryId]?.[filePath];
      const mainFile = filesBucket[`/${filePath}`];
      const mainContent =
        originalContent ??
        (mainFile ? decodeWithBom(mainFile.file.content) : null);

      if (mainContent) {
        const totalBlocks = parseConflictMarkers(mainContent).length;
        if (totalBlocks > 0) {
          storeApi.dispatch(
            setAllBlockConflictResolutions({
              repositoryId,
              filePath,
              choice:
                resolution === ConflictResolutionSide.OURS
                  ? BlockResolutionChoice.ACCEPT_CURRENT
                  : BlockResolutionChoice.ACCEPT_INCOMING,
              totalBlocks,
            })
          );
        }
      }
      return;
    }

    if (
      !setBlockConflictResolution.match(action) &&
      !setAllBlockConflictResolutions.match(action)
    ) {
      return;
    }

    const { filePath } = action.payload as { filePath: string };
    const state = storeApi.getState();

    // Guard: for bulk resolves, non-current files are already written to disk
    // by the setConflictResolution handler above. Skip to avoid writing the
    // current file's merged content to a different file's path.
    if (setAllBlockConflictResolutions.match(action)) {
      const selectedPath = fileTreeSelectedPathSelector(state);
      if (selectedPath !== `/${filePath}`) return;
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
