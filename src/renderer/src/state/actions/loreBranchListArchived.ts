// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreBranchListArgs } from "@lore-vcs/sdk/types/args";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

interface BranchListArchivedArgs {
  repositoryId: string;
  path: string;
}

// Fetch locally-deleted (archived) branch tombstones via onEvent. Passes no
// metadata so loreMiddleware skips folding — the live entries this call also
// streams must not churn branchesSlice (would loop onDidChangeBranches →
// refetch).
export const loreBranchListArchived = createAsyncThunk<
  LoreBranchListEntryEventData[],
  BranchListArchivedArgs
>("lore/branchListArchived", async ({ path }) => {
  const archived: LoreBranchListEntryEventData[] = [];

  await awaitLoreInvoke<LoreBranchListArgs>({
    args: {
      commandId: ulid(),
      loreLibCall: "branchList",
      loreLibArgs: { archived: true },
      repositoryPath: path,
    },
    onEvent: (event) => {
      if (event.tag === LoreEventTag.BRANCH_LIST_ENTRY && event.data.archived) {
        archived.push(event.data);
      }
    },
  });

  return archived;
});
