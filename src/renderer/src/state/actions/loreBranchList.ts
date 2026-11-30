// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { registerCancellableRead } from "@renderer/utils/loreReadCancellation";
import { ulid } from "ulid";

import type { LoreBranchListArgs } from "@lore-vcs/sdk/types/args";

export interface BranchListMetadata {
  repositoryId: string;
}

type BranchListArgs = {
  path: string;
  force?: boolean;
  showProgress?: boolean;
  // See loreLoadRepository's `background`.
  background?: boolean;
} & BranchListMetadata;

export const loreBranchList = createAsyncThunk<void, BranchListArgs>(
  "lore/branchList",
  async ({ path, repositoryId, force = false }, { signal, requestId }) => {
    const key = `branchList:${repositoryId}`;

    // Registered so a repository switch can cancel this read — the slowest
    // call measured (4.7s on large repos), and its result is worthless in the
    // next repository. Cancelling mid-stream is safe: entries upsert as they
    // arrive and the prune only runs on BRANCH_LIST_END, which a cancelled
    // stream never emits.
    //
    // A local controller rather than thunkAPI.signal directly: the registry
    // must be able to abort from outside this dispatch, which RTK's signal
    // does not allow. RTK aborts funnel into the same controller so both
    // cancellation paths share one signal.
    const controller = new AbortController();
    const onRtkAbort = () => controller.abort();
    signal.addEventListener("abort", onRtkAbort);
    if (signal.aborted) controller.abort();
    const unregister = registerCancellableRead("branchList", {
      abort: () => controller.abort(),
      repositoryPath: path,
    });

    try {
      await enqueueLoreCall(
        key,
        () =>
          awaitLoreInvoke<LoreBranchListArgs>({
            signal: controller.signal,
            // Settling retires the stream in branchesSlice and may open the
            // list gate, so it must follow BRANCH_LIST_END's prune.
            resolveOnComplete: true,
            args: {
              commandId: requestId,
              loreLibCall: "branchList",
              loreLibArgs: {},
              repositoryPath: path,
              metadata: {
                repositoryId,
              },
            },
          }),
        {
          minIntervalMs: 60_000,
          force,
          scope: path,
          signal: controller.signal,
        }
      );
    } finally {
      unregister();
      signal.removeEventListener("abort", onRtkAbort);
    }

    return;
  },
  // The RTK requestId doubles as the lore commandId, so branchesSlice can match
  // a settlement to the stream it ran and keep the list gate closed while any
  // other stream is still active. ulid keeps the commandId format unchanged.
  { idGenerator: () => ulid() }
);
