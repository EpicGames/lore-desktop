// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction, createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import {
  BRANCH_LIST_SPLIT_ENABLED,
  branchListGlobalArgs,
  branchListQueueKey,
} from "@renderer/utils/branchListScope";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { registerCancellableRead } from "@renderer/utils/loreReadCancellation";
import { ulid } from "ulid";

import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";

import type { RootState } from "../store";
import type { LoreBranchListArgs } from "@lore-vcs/sdk/types/args";
import type { BranchListLocation } from "@renderer/utils/branchListScope";

export interface BranchListMetadata {
  repositoryId: string;
}

type BranchListArgs = {
  path: string;
  location: BranchListLocation;
  force?: boolean;
  showProgress?: boolean;
  // See loreLoadRepository's `background`.
  background?: boolean;
} & BranchListMetadata;

// Dispatched when the queue runs a listing, before the invoke: the latest started
// run owns its locations. A deduped or cache-served call never runs, so never owns.
export const loreBranchListStarted = createAction<{
  repositoryId: string;
  // Absent for the combined stream (split off), which lists both locations.
  location?: BranchListLocation;
  commandId: string;
}>("lore/branchList/started");

export const loreBranchList = createAsyncThunk<
  void,
  BranchListArgs,
  { state: RootState }
>(
  "lore/branchList",
  async (
    { path, repositoryId, location, force = false },
    { signal, requestId, getState, dispatch }
  ) => {
    if (
      BRANCH_LIST_SPLIT_ENABLED &&
      location === "remote" &&
      repositoryIsLocalOnlySelector(getState(), path)
    ) {
      return;
    }
    // With the split off, the remote listing is redundant: the local one
    // streams both locations.
    if (!BRANCH_LIST_SPLIT_ENABLED && location === "remote") return;

    const key = branchListQueueKey(location, repositoryId);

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
        () => {
          dispatch(
            loreBranchListStarted({
              repositoryId,
              location: BRANCH_LIST_SPLIT_ENABLED ? location : undefined,
              commandId: requestId,
            })
          );
          return awaitLoreInvoke<LoreBranchListArgs>({
            signal: controller.signal,
            // Settling retires the stream in branchesSlice and may open the
            // list gate, so it must follow BRANCH_LIST_END's prune.
            resolveOnComplete: true,
            args: {
              commandId: requestId,
              loreLibCall: "branchList",
              loreGlobalArgs: BRANCH_LIST_SPLIT_ENABLED
                ? branchListGlobalArgs(location)
                : undefined,
              loreLibArgs: {},
              repositoryPath: path,
              metadata: {
                repositoryId,
              },
            },
          });
        },
        {
          minIntervalMs: 60_000,
          force,
          scope: path,
          // Foreground for remote too: in the background pool a sync's refresh
          // waited ~12 s behind history loads. Remote listings are rare.
          priority: "foreground",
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
