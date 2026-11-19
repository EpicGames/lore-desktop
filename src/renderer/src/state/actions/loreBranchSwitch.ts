// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import {
  cancelReads,
  isSameRepositoryPath,
} from "@renderer/utils/loreReadCancellation";
import {
  createSyncProgressReporter,
  nextSyncProgress,
} from "@renderer/utils/syncProgress";
import { ulid } from "ulid";

import { createRowProgressReporter } from "./progressRow";
import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";
import { setBackgroundProcessProgress } from "../slices/backgroundProcessesSlice";

import type { RootState } from "../store";
import type { LoreBranchSwitchArgs } from "@lore-vcs/sdk/types/args";

interface BranchSwitchMetadata {
  repositoryId: string;
}

interface BranchSwitchRequest {
  repositoryPath: string;
  branch: string;
  force?: boolean;
  showProgress?: boolean;
  // See ProgressRowRequest.
  showDeferredProgress?: boolean;
}

export const loreBranchSwitch = createAsyncThunk<
  void,
  BranchSwitchRequest & BranchSwitchMetadata,
  { state: RootState }
>(
  "lore/branchSwitch",
  async (
    {
      repositoryPath,
      branch,
      force,
      repositoryId,
      showProgress,
      showDeferredProgress,
    },
    { dispatch, getState, requestId }
  ) => {
    // Switching branches supersedes this repository's in-flight revision
    // reads — they'd keep streaming the old branch's history into a bucket the
    // user is leaving while holding queue keys the new branch's reads need.
    cancelReads("revisionHistory", (read) =>
      isSameRepositoryPath(read.repositoryPath, repositoryPath)
    );

    // branchSwitch acquires the remote resolving the target; skip it offline for local-only repos.
    const isLocalOnly = repositoryIsLocalOnlySelector(
      getState(),
      repositoryPath
    );

    // The row exists only when asked for; the newer deferred path gets the
    // 250 ms throttle, the shown path keeps its existing reporter.
    const onEvent = showProgress
      ? createSyncProgressReporter((progress) =>
          dispatch(setBackgroundProcessProgress({ id: requestId, progress }))
        )
      : createRowProgressReporter(
          dispatch,
          showDeferredProgress ? requestId : undefined,
          nextSyncProgress
        );

    await awaitLoreInvoke<LoreBranchSwitchArgs>({
      onEvent,
      // Resolve on COMPLETE, not BRANCH_SWITCH_END: the SDK keeps
      // synchronizing state after BRANCH_SWITCH_END, and fulfilling early let
      // a concurrent status read (dispatched off this thunk's .fulfilled, see
      // refreshRepositoryStatusMiddleware) race that in-flight sync and fail
      // with "Address not found" (ref 22009).
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "branchSwitch",
        repositoryPath,
        loreLibArgs: { branch },
        loreGlobalArgs: { force, ...(isLocalOnly ? { offline: true } : {}) },
        metadata: {
          repositoryId,
        },
      },
    });
  }
);
