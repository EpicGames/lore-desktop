// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { removeTempFiles } from "@renderer/utils/removeTempFiles";
import { nextDeletionAwareSyncProgress } from "@renderer/utils/syncProgress";
import { ulid } from "ulid";

import { createRowProgressReporter, progressRowIdFor } from "./progressRow";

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
  async (
    { repositoryPath, repositoryId, showProgress },
    { dispatch, getState, requestId }
  ) => {
    const state = getState() as RootState;
    const originalContents =
      state.submitFlow.conflictOriginalContents[repositoryId] ?? {};
    const tempFilePaths = Object.keys(originalContents);

    await awaitLoreInvoke<LoreBranchMergeAbortArgs>({
      // Aborting restores the pre-merge files through the sync machinery.
      onEvent: createRowProgressReporter(
        dispatch,
        progressRowIdFor({ showProgress }, requestId),
        nextDeletionAwareSyncProgress
      ),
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
