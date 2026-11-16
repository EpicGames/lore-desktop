// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchArchiveArgs } from "@lore-vcs/sdk/types/args";

interface BranchArchiveMetadata {
  repositoryId: string;
}

interface BranchArchiveRequest {
  repositoryPath: string;
  branch: string;
  showProgress?: boolean;
}

export const loreBranchArchive = createAsyncThunk<
  void,
  BranchArchiveRequest & BranchArchiveMetadata
>("lore/branchArchive", async ({ repositoryPath, branch, repositoryId }) => {
  await awaitLoreInvoke<LoreBranchArchiveArgs>({
    args: {
      commandId: ulid(),
      loreLibCall: "branchArchive",
      repositoryPath,
      loreLibArgs: { branch },
      metadata: {
        repositoryId,
      },
    },
    successTags: [LoreEventTag.BRANCH_ARCHIVE],
  });
});
