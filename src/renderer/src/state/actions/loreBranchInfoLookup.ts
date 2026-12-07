// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { ulid } from "ulid";

import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";

import type { RootState } from "../store";
import type { LoreBranchInfoArgs } from "@lore-vcs/sdk/types/args";
import type {
  LoreBranchInfoEventData,
  LoreEvent,
} from "@lore-vcs/sdk/types/events";

const LOOKUP_RETRY_MS = 60_000;

export interface BranchInfoLookupArgs {
  repositoryId: string;
  path: string;
  // Branch name or id; `branch info` accepts either.
  branch: string;
}

export const loreBranchInfoLookup = createAsyncThunk<
  LoreBranchInfoEventData | null,
  BranchInfoLookupArgs,
  { state: RootState }
>(
  "lore/branchInfoLookup",
  async ({ path, branch }, { getState }) => {
    let info: LoreBranchInfoEventData | null = null;
    // Offline for local-only repos: resolving the remote would hang on a server
    // that does not exist.
    const isLocalOnly = repositoryIsLocalOnlySelector(getState(), path);

    await enqueueLoreCall(
      `branchInfo:${path}:${branch}`,
      () =>
        awaitLoreInvoke<LoreBranchInfoArgs>({
          // The caller reads the slice on resolve, and the invoke reply can
          // beat the streamed event.
          resolveOnComplete: true,
          onEvent: (event: LoreEvent) => {
            if (event.tag === LoreEventTag.BRANCH_INFO) info = event.data;
          },
          args: {
            commandId: ulid(),
            loreLibCall: "branchInfo",
            loreGlobalArgs: isLocalOnly ? { offline: true } : undefined,
            loreLibArgs: { branch },
            repositoryPath: path,
          },
        }),
      { scope: path, priority: "background" }
    );

    return info;
  },
  {
    // A miss is remembered as null; a failed lookup is retried only after
    // LOOKUP_RETRY_MS so an unreachable branch is not retried on every load.
    condition: ({ repositoryId, branch }, { getState }) => {
      const { lookedUp, lookupFailedAt } = getState().branches;
      if (!Object.hasOwn(lookedUp?.[repositoryId] ?? {}, branch)) return true;
      const failedAt = lookupFailedAt?.[repositoryId]?.[branch];
      return failedAt !== undefined && Date.now() - failedAt >= LOOKUP_RETRY_MS;
    },
  }
);
