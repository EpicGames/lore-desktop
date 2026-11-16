// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchMergeResolveMineArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeResolveMineMetadata {
  repositoryId: string;
}

type BranchMergeResolveMineRequest = LoreBranchMergeResolveMineArgs & {
  repositoryPath: string;
};

export const loreBranchMergeResolveMine = createAsyncThunk<
  void,
  BranchMergeResolveMineRequest & BranchMergeResolveMineMetadata
>(
  "lore/branchMergeResolveMine",
  async ({ repositoryPath, paths, repositoryId }) => {
    await awaitLoreInvoke<LoreBranchMergeResolveMineArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchMergeResolveMine",
        repositoryPath,
        loreLibArgs: { paths },
        metadata: {
          repositoryId,
        },
      },
    });
  }
);
