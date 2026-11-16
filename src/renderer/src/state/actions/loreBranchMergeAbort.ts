// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { removeTempFiles } from "@renderer/utils/removeTempFiles";
import { ulid } from "ulid";

import type { RootState } from "../store";
import type { LoreBranchMergeAbortArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeAbortMetadata {
  repositoryId: string;
}

type BranchMergeAbortRequest = {
  repositoryPath: string;
  showProgress?: boolean;
};

export const loreBranchMergeAbort = createAsyncThunk<
  void,
  BranchMergeAbortRequest & BranchMergeAbortMetadata
>(
  "lore/branchMergeAbort",
  async ({ repositoryPath, repositoryId }, { getState }) => {
    const state = getState() as RootState;
    const originalContents =
      state.submitFlow.conflictOriginalContents[repositoryId] ?? {};
    const tempFilePaths = Object.keys(originalContents);

    await awaitLoreInvoke<LoreBranchMergeAbortArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchMergeAbort",
        repositoryPath,
        loreLibArgs: {},
        metadata: {
          repositoryId,
        },
      },
    });

    // Clean up temp files
    await removeTempFiles(tempFilePaths);
  }
);
