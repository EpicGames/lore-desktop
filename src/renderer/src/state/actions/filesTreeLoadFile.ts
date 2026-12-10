// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAction, createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { isSupportedImage } from "@renderer/utils/isSupportedImage";
import { ulid } from "ulid";

import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { LoreFileDiffArgs } from "@lore-vcs/sdk/types/args";
import type {
  LoreFileDiffEvent,
  LoreFileDiffEventData,
} from "@lore-vcs/sdk/types/events";
import type { FsFile } from "@shared/fs";

// Shared empty buffer for image files served via protocol (avoids allocating per call)
export const EMPTY_BUFFER = new ArrayBuffer(0);

export interface FileMetadata {
  timestamp: number | null;
  revisionHash: string | null;
  revisionNumber: number | null;
}

// Lets the preview render before fileDiff, which queues behind scans and
// status reads in the shared Lore worker.
export const filesTreeLoadFileContentRead = createAction<{
  hashId: string;
  path: string;
  requestId: string;
  file: FsFile;
}>("filesTree/loadFile/contentRead");

export const filesTreeLoadFile = createAsyncThunk<
  {
    file: FsFile;
    fileDiffData: LoreFileDiffEventData | null;
    metadata: FileMetadata | null;
  },
  {
    hashId: string;
    path: string;
    repositoryPath: string;
    filePath?: string;
    operation?: string;
  },
  { state: RootState }
>(
  "filesTree/loadFile",
  async (
    { hashId, path, repositoryPath, filePath, operation: operationRef },
    { dispatch, getState, requestId, signal }
  ) => {
    const operation = fromOperationRef(operationRef);
    // Skip loading content for supported images - protocol will serve them directly
    const fileResult = await (operation
      ? operation.ipc("loadRepositoryFile", () =>
          window.api.loadRepositoryFile(path)
        )
      : window.api.loadRepositoryFile(path));
    const file = isSupportedImage(path)
      ? { ...fileResult, content: EMPTY_BUFFER }
      : fileResult;
    if (file.isTooLargeToPreview) {
      return { file, fileDiffData: null, metadata: null };
    }
    const relativePath = path.replace(/^\//, ""); // drop leading slash if present
    // A conflict's view needs the full load; its raw markers must not show first.
    // Its side files pass filePath, and each early update would rebuild the view.
    const isConflictFile =
      filePath !== undefined ||
      lastLoadedRepositorySelector(getState())?.statusFiles.some(
        (s) => s.path === relativePath && s.flagConflict
      );
    if (!isConflictFile && !signal.aborted) {
      dispatch(filesTreeLoadFileContentRead({ hashId, path, requestId, file }));
    }
    const root = repositoryPath.replace(/\/$/, ""); // drop trailing slash if present

    let fileDiffData: LoreFileDiffEventData | null = null;

    // signal: selecting another file (or navigating away) aborts this dispatch
    // from filesTreeMiddleware, cancelling the fileDiff so the newly selected
    // file's diff doesn't queue behind a stale one.
    await awaitLoreInvoke<LoreFileDiffArgs>({
      signal,
      operation,
      args: {
        commandId: ulid(),
        repositoryPath: repositoryPath,
        loreLibCall: "fileDiff",
        loreLibArgs: {
          paths: [`${root}/${relativePath}`],
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.FILE_DIFF) {
          fileDiffData = (event as LoreFileDiffEvent).data;
        }
      },
    });

    return {
      file,
      fileDiffData,
      metadata: null,
    };
  }
);
