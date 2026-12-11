// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction, createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import {
  BRANCH_LIST_SPLIT_ENABLED,
  branchListGlobalArgs,
  branchListQueueKey,
} from "@renderer/utils/branchListScope";
import { runProgressRowCommand } from "@renderer/utils/loreProgressRowCommands";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { registerCancellableRead } from "@renderer/utils/loreReadCancellation";
import { ulid } from "ulid";

import { progressRowIdFor } from "./progressRow";
import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";

import type { RootState } from "../store";
import type { LoreBranchListArgs } from "@lore-vcs/sdk/types/args";
import type { BranchListLocation } from "@renderer/utils/branchListScope";

// Remote only: with the server unreachable the SDK has hung for 5-9 minutes
// with no error, keeping the toast up and the banner away.
export const REMOTE_BRANCH_LIST_TIMEOUT_MS = 60_000;

export interface BranchListMetadata {
  repositoryId: string;
}

type BranchListArgs = {
  path: string;
  location: BranchListLocation;
  force?: boolean;
  showProgress?: boolean;
  showDeferredProgress?: boolean;
  // See loreLoadRepository's `background`.
  background?: boolean;
  userRequested?: boolean;
  // From toOperationRef; whoever opened the operation settles it.
  operation?: string;
} & BranchListMetadata;

// Dispatched when the queue runs a listing, before the invoke: the latest started
// run owns its locations. A deduped or cache-served call never runs, so never owns.
export const loreBranchListStarted = createAction<{
  repositoryId: string;
  // Absent for the combined stream (split off), which lists both locations.
  location?: BranchListLocation;
  commandId: string;
}>("lore/branchList/started");

// Aborts the invoke on timeout but rejects with a plain Error: an AbortError
// would read as a deliberate cancel, so no banner would explain the failure.
async function failOnTimeout<T>(
  invoke: Promise<T>,
  controller: AbortController,
  timeoutMs: number
): Promise<T> {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await invoke;
  } catch (err) {
    if (timedOut) {
      throw new Error(
        `Listing remote branches timed out after ${timeoutMs / 1000} s`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const loreBranchList = createAsyncThunk<
  void,
  BranchListArgs,
  { state: RootState }
>(
  "lore/branchList",
  async (request, { signal, requestId, getState, dispatch }) => {
    const {
      path,
      repositoryId,
      location,
      force = false,
      operation: operationRef,
    } = request;
    const operation = fromOperationRef(operationRef);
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
      queueKey: key,
    });

    try {
      await enqueueLoreCall(
        key,
        (context) => {
          dispatch(
            loreBranchListStarted({
              repositoryId,
              location: BRANCH_LIST_SPLIT_ENABLED ? location : undefined,
              commandId: requestId,
            })
          );
          const invoke = runProgressRowCommand(
            {
              commandId: requestId,
              ownsRow: progressRowIdFor(request, requestId) !== undefined,
              signal: controller.signal,
            },
            () =>
              awaitLoreInvoke<LoreBranchListArgs>({
                enqueuedAt: context?.enqueuedAt,
                queueRun: context?.run,
                operation,
                signal: controller.signal,
                // Settling retires the stream in branchesSlice and may open
                // the list gate, so it must follow BRANCH_LIST_END's prune.
                resolveOnComplete: true,
                args: {
                  commandId: requestId,
                  trigger: request.userRequested ? "user" : undefined,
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
              })
          );
          return location === "remote"
            ? failOnTimeout(invoke, controller, REMOTE_BRANCH_LIST_TIMEOUT_MS)
            : invoke;
        },
        {
          minIntervalMs: 60_000,
          force,
          scope: path,
          // Foreground for remote too: in the background pool a sync's refresh
          // waited ~12 s behind history loads. Remote listings are rare.
          priority: "foreground",
          signal: controller.signal,
          operation,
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
