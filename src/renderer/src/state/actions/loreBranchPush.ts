// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchPushArgs } from "@lore-vcs/sdk/types/args";

interface BranchPushMetadata {
  repositoryId: string;
}

type BranchPushRequest = LoreBranchPushArgs & {
  repositoryPath: string;
  force?: boolean;
  showProgress?: boolean;
};

export const loreBranchPush = createAsyncThunk<
  void,
  BranchPushRequest & BranchPushMetadata
>(
  "lore/branchPush",
  async ({ repositoryPath, branch, repositoryId, force }) => {
    await awaitLoreInvoke<LoreBranchPushArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "branchPush",
        repositoryPath,
        loreLibArgs: { branch },
        loreGlobalArgs: { force },
        metadata: {
          repositoryId,
        },
      },
    });
  }
);
