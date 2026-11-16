// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { toRepositoryRelativePath } from "@renderer/utils/toRepositoryRelativePaths";
import { ulid } from "ulid";

import { setOptimisticStagingBulk } from "../slices/submitFlowSlice";

import type { LoreFileStageArgs } from "@lore-vcs/sdk/types/args";

export interface FileStageMetadata {
  repositoryId: string;
}

type LoreFileStageRequest = LoreFileStageArgs & {
  repositoryPath: string;
  paths: string[];
  showProgress?: boolean;
};

export const loreFileStage = createAsyncThunk<
  void,
  LoreFileStageRequest & FileStageMetadata
>(
  "lore/fileStage",
  async ({ repositoryPath, repositoryId, paths }, { dispatch }) => {
    // One bulk dispatch for immediate UI feedback: per-path dispatches would
    // re-render the whole tree once per file on multi-path stages.
    const entries: Record<string, boolean> = Object.create(null);
    for (const fullPath of paths) {
      entries[toRepositoryRelativePath(repositoryPath, fullPath)] = true;
    }
    dispatch(setOptimisticStagingBulk({ repositoryId, entries }));
    await awaitLoreInvoke<LoreFileStageArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "fileStage",
        repositoryPath: repositoryPath,
        loreLibArgs: {
          paths,
        },
        metadata: {},
      },
    });
  }
);
