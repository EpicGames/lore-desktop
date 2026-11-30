// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchDiffArgs } from "@lore-vcs/sdk/types/args";

interface BranchDiffMetadata {
  repositoryId: string;
}

type BranchDiffRequest = LoreBranchDiffArgs & {
  repositoryPath: string;
  showProgress?: boolean;
};

export const loreBranchDiff = createAsyncThunk<
  { conflictsCount: number; changesCount: number } | undefined,
  BranchDiffRequest & BranchDiffMetadata
>(
  "lore/branchDiff",
  async ({ repositoryPath, source, target, repositoryId }, { signal }) => {
    let conflictsCount = -1;
    // Auto-resolved changes the merge would apply; zero means a no-op merge.
    let changesCount = 0;

    await awaitLoreInvoke<LoreBranchDiffArgs>({
      // Aborting kills the worker running the diff.
      signal,
      args: {
        commandId: ulid(),
        loreLibCall: "branchDiff",
        repositoryPath,
        loreLibArgs: { source, target, autoResolve: true },
        metadata: {
          repositoryId,
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.BRANCH_DIFF_CONFLICT_BEGIN) {
          conflictsCount = (event.data as { conflictsCount: number })
            .conflictsCount;
        } else if (event.tag === LoreEventTag.BRANCH_DIFF_CHANGE) {
          changesCount += 1;
        }
      },
      successTags: [LoreEventTag.BRANCH_DIFF_END],
    });

    // The subscription stays alive until the invoke resolves, so a CONFLICT_BEGIN
    // at or after DIFF_END still reaches onEvent; conflictsCount is reliable here.
    if (conflictsCount >= 0) {
      return { conflictsCount, changesCount };
    }
    return { conflictsCount: 0, changesCount };
  }
);
