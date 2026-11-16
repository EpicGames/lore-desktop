// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { hashFromString } from "@renderer/utils/hashFromString";
import { ulid } from "ulid";

import type { LoreFileWriteArgs } from "@lore-vcs/sdk/types/args";
import type { FsFile } from "@shared/fs";

export interface FileWriteMetadata {}

type LoreFileWriteRequest = Required<
  Omit<LoreFileWriteArgs, "output" | "address">
> & {
  repositoryPath: string;
  force?: boolean;
};

export const loreFileWrite = createAsyncThunk<
  FsFile,
  LoreFileWriteRequest & FileWriteMetadata
>("lore/fileWrite", async ({ repositoryPath, force, ...fileWriteArgs }) => {
  const sourcePath = await window.api.getRepositoryPath(fileWriteArgs.path);
  const tmpFilePath = await hashFromString(
    fileWriteArgs.revision + "-" + fileWriteArgs.path
  );
  const outputPath = await window.api.getTmpFilesPath(tmpFilePath);

  await awaitLoreInvoke<LoreFileWriteArgs>({
    args: {
      commandId: ulid(),
      loreLibCall: "fileWrite",
      repositoryPath: repositoryPath,
      loreLibArgs: {
        ...fileWriteArgs,
        path: sourcePath.path,
        output: outputPath,
      },
      loreGlobalArgs: { force },
      metadata: {},
    },
  });

  const fileContents = await window.api.loadTmpFile(tmpFilePath);

  return fileContents;
});
