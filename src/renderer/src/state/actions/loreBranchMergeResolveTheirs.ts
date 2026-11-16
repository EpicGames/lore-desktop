// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchMergeResolveTheirsArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeResolveTheirsMetadata {
  repositoryId: string;
}

type BranchMergeResolveTheirsRequest = LoreBranchMergeResolveTheirsArgs & {
  repositoryPath: string;
};

export const loreBranchMergeResolveTheirs = createAsyncThunk<
  void,
  BranchMergeResolveTheirsRequest & BranchMergeResolveTheirsMetadata
>(
  "lore/branchMergeResolveTheirs",
  async ({ repositoryPath, paths, repositoryId }) => {
    await awaitLoreInvoke<LoreBranchMergeResolveTheirsArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchMergeResolveTheirs",
        repositoryPath,
        loreLibArgs: { paths },
        metadata: {
          repositoryId,
        },
      },
    });
  }
);
