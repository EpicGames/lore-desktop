// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchMergeResolveTheirsArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeResolveTheirsMetadata {
  repositoryId: string;
}

type BranchMergeResolveTheirsRequest = LoreBranchMergeResolveTheirsArgs & {
  repositoryPath: string;
  // From the caller's operation; whoever opened it settles it.
  operation?: string;
};

export const loreBranchMergeResolveTheirs = createAsyncThunk<
  void,
  BranchMergeResolveTheirsRequest & BranchMergeResolveTheirsMetadata
>(
  "lore/branchMergeResolveTheirs",
  async ({ repositoryPath, paths, repositoryId, operation }) => {
    await awaitLoreInvoke<LoreBranchMergeResolveTheirsArgs>({
      operation: fromOperationRef(operation),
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
