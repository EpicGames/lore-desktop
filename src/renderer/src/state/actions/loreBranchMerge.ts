// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";

import type { RootState } from "../store";
import type { LoreBranchMergeStartArgs } from "@lore-vcs/sdk/types/args";

interface BranchMergeMetadata {
  repositoryId: string;
}

type BranchMergeRequest = LoreBranchMergeStartArgs & {
  repositoryPath: string;
  showProgress?: boolean;
};

export const loreBranchMerge = createAsyncThunk<
  void,
  BranchMergeRequest & BranchMergeMetadata,
  { state: RootState }
>(
  "lore/branchMerge",
  async ({ repositoryPath, branch, message, repositoryId }, { getState }) => {
    // branchMergeStart acquires the remote; skip it offline for local-only repos.
    const isLocalOnly = repositoryIsLocalOnlySelector(
      getState(),
      repositoryPath
    );

    await awaitLoreInvoke<LoreBranchMergeStartArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchMergeStart",
        repositoryPath,
        loreGlobalArgs: isLocalOnly ? { offline: true } : undefined,
        loreLibArgs: { branch, message },
        metadata: { repositoryId },
      },
      successTags: [LoreEventTag.BRANCH_MERGE_START_END],
    });
  }
);
