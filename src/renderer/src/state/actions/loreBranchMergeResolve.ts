// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchMergeResolveArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeResolveMetadata {
  repositoryId: string;
}

type BranchMergeResolveRequest = LoreBranchMergeResolveArgs & {
  repositoryPath: string;
  // From the caller's operation; whoever opened it settles it.
  operation?: string;
};

export const loreBranchMergeResolve = createAsyncThunk<
  void,
  BranchMergeResolveRequest & BranchMergeResolveMetadata
>(
  "lore/branchMergeResolve",
  async ({ repositoryPath, paths, repositoryId, operation }) => {
    await awaitLoreInvoke<LoreBranchMergeResolveArgs>({
      operation: fromOperationRef(operation),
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
