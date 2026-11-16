// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { isSupportedImage } from "@renderer/utils/isSupportedImage";
import { ulid } from "ulid";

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
  }
>("filesTree/loadFile", async ({ path, repositoryPath }, { signal }) => {
  // Skip loading content for supported images - protocol will serve them directly
  const fileResult = await window.api.loadRepositoryFile(path);
  const file = isSupportedImage(path)
    ? { ...fileResult, content: EMPTY_BUFFER }
    : fileResult;

  const relativePath = path.replace(/^\//, ""); // drop leading slash if present
  const root = repositoryPath.replace(/\/$/, ""); // drop trailing slash if present

  let fileDiffData: LoreFileDiffEventData | null = null;

  // signal: selecting another file (or navigating away) aborts this dispatch
  // from filesTreeMiddleware, cancelling the fileDiff so the newly selected
  // file's diff doesn't queue behind a stale one.
  await awaitLoreInvoke<LoreFileDiffArgs>({
    signal,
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
});
