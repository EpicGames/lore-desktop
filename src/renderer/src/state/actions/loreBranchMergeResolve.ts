// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchMergeResolveArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeResolveMetadata {
  repositoryId: string;
}

type BranchMergeResolveRequest = LoreBranchMergeResolveArgs & {
  repositoryPath: string;
};

export const loreBranchMergeResolve = createAsyncThunk<
  void,
  BranchMergeResolveRequest & BranchMergeResolveMetadata
>(
  "lore/branchMergeResolve",
  async ({ repositoryPath, paths, repositoryId }) => {
    await awaitLoreInvoke<LoreBranchMergeResolveArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchMergeResolve",
        repositoryPath,
        loreLibArgs: { paths },
        metadata: {
          repositoryId,
        },
      },
    });
  }
);
