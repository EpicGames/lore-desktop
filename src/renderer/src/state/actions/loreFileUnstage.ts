// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { toRepositoryRelativePath } from "@renderer/utils/toRepositoryRelativePaths";
import { ulid } from "ulid";

import { setOptimisticStagingBulk } from "../slices/submitFlowSlice";

import type { LoreFileUnstageArgs } from "@lore-vcs/sdk/types/args";

export interface FileUnstageMetadata {
  repositoryId: string;
}

type LoreFileUnstageRequest = LoreFileUnstageArgs & {
  repositoryPath: string;
  paths: string[];
  showProgress?: boolean;
};

export const loreFileUnstage = createAsyncThunk<
  void,
  LoreFileUnstageRequest & FileUnstageMetadata
>(
  "lore/fileUnstage",
  async ({ repositoryPath, repositoryId, paths }, { dispatch }) => {
    // One bulk dispatch for immediate UI feedback: per-path dispatches would
    // re-render the whole tree once per file on "Unstage all" / "Revert all".
    const entries: Record<string, boolean> = Object.create(null);
    for (const fullPath of paths) {
      entries[toRepositoryRelativePath(repositoryPath, fullPath)] = false;
    }
    dispatch(setOptimisticStagingBulk({ repositoryId, entries }));
    await awaitLoreInvoke<LoreFileUnstageArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "fileUnstage",
        repositoryPath: repositoryPath,
        loreLibArgs: {
          paths,
        },
        metadata: {},
      },
    });
  }
);
