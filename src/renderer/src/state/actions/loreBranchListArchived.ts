// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import {
  BRANCH_LIST_SPLIT_ENABLED,
  branchListGlobalArgs,
} from "@renderer/utils/branchListScope";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { ulid } from "ulid";

import type { LoreBranchListArgs } from "@lore-vcs/sdk/types/args";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

interface BranchListArchivedArgs {
  repositoryId: string;
  path: string;
  // Set when the live list just lost a branch: a run already in flight may
  // have started before the archive, so wait for it and then read again.
  force?: boolean;
  // From toOperationRef; whoever opened the operation settles it.
  operation?: string;
}

// Fetch locally-deleted (archived) branch tombstones via onEvent. Passes no
// metadata so loreMiddleware skips folding — the live entries this call also
// streams must not churn branchesSlice (would loop onDidChangeBranches →
// refetch).
export const loreBranchListArchived = createAsyncThunk<
  LoreBranchListEntryEventData[],
  BranchListArchivedArgs
>(
  "lore/branchListArchived",
  ({ repositoryId, path, force = false, operation }) => {
    const handle = fromOperationRef(operation);
    // Each call streams the whole local branch list (archived: true returns
    // live entries too), so every call counts against the repository's concurrency
    // cap and unforced calls share one run. Forced calls always run their own.
    return enqueueLoreCall(
      `branchListArchived:${repositoryId}`,
      async (context) => {
        const archived: LoreBranchListEntryEventData[] = [];
        await awaitLoreInvoke<LoreBranchListArgs>({
          enqueuedAt: context?.enqueuedAt,
          queueRun: context?.run,
          operation: handle,
          args: {
            commandId: ulid(),
            loreLibCall: "branchList",
            // Tombstones are local; skipping the remote stream avoids megabytes
            // of live remote entries per call on large repositories.
            loreGlobalArgs: BRANCH_LIST_SPLIT_ENABLED
              ? branchListGlobalArgs("local")
              : undefined,
            loreLibArgs: { archived: true },
            repositoryPath: path,
          },
          // The invoke reply can beat the streamed entries; wait for COMPLETE.
          resolveOnComplete: true,
          onEvent: (event) => {
            if (
              event.tag === LoreEventTag.BRANCH_LIST_ENTRY &&
              event.data.archived
            ) {
              archived.push(event.data);
            }
          },
        });
        return archived;
      },
      { minIntervalMs: 30_000, force, scope: path, operation: handle }
    );
  }
);
