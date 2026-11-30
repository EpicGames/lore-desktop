// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import { REPOSITORY_WATCH_DEBOUNCE_MS } from "@shared/fs";

import { anyRevisionFetchUnconfirmed } from "./anyRevisionFetchUnconfirmed";
import { isRepositoryWrite } from "./repositoryWriteActions";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreMarkDirty } from "../actions/loreMarkDirty";
import { loreRevisionHistory } from "../actions/loreRevisionHistory";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import {
  markBranchRevisionsStale,
  pruneStaleBranchRevisions,
} from "../slices/revisionsSlice";

import type { AppDispatch, RootState } from "../store";

// The repo metadata (.lore/.urc) changed on disk without an in-app action that
// triggered it — typically a commit/sync made from the CLI while the same repo
// is open here. Re-read status so committed files stop showing as modified, and
// reload the current branch's revision list so the new revision appears.

// The signal is debounced, so it describes the repository as of up to that long
// ago; the margin covers fs event delivery lag on top of it.
const OWN_WRITE_WINDOW_MS = REPOSITORY_WATCH_DEBOUNCE_MS + 500;

const isCompletedRepoWideRead = (action: unknown): boolean =>
  loreLoadRepository.fulfilled.match(action) &&
  !(action as ReturnType<typeof loreLoadRepository.fulfilled>).meta.arg
    .statusArgs?.paths?.length;

export const repositoryMetaMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  let lastOwnWriteAt = 0;
  // Mark-dirty writes .lore once per chunk but settles once, after the last
  // chunk, so a slow run would outlast the window from its earlier writes.
  let markDirtyRunsInFlight = 0;

  window.api.onRepositoryMetaChange(async () => {
    // Our own writes touch .lore too, and each already drives its own refresh.
    // The in-flight flags below cannot catch them: the signal arrives after the
    // action settled, so it is compared against a timestamp instead.
    if (markDirtyRunsInFlight > 0) return;
    if (Date.now() - lastOwnWriteAt < OWN_WRITE_WINDOW_MS) return;

    const state = storeApi.getState();
    const repository = lastLoadedRepositorySelector(state);
    const repositoryPath = repository?.repositoryPath;
    if (!repositoryPath) return;

    // An in-app commit/sync/branch-switch/merge already drives its own refresh
    // and writes to .lore as it runs. Skip so we don't race its multi-step work
    // with a redundant read.
    if (
      state.branches.isSwitchingBranch ||
      state.branches.isMergingBranch ||
      state.revisions.isCommitting ||
      state.revisions.isSyncing
    ) {
      return;
    }

    storeApi.dispatch(
      loreLoadRepository({
        path: repositoryPath,
        background: true,
        statusArgs: { staged: true, checkDirty: true },
      })
    );

    const repositoryId = repository?.id;
    const branchId = state.branches.selectedBranchId;
    if (!repositoryId || !branchId) return;

    storeApi.dispatch(markBranchRevisionsStale({ repositoryId, branchId }));

    // Local-only repos have no remote; skip the remote fetch (fails on localhost).
    const isLocalOnly = repository?.isLocalOnly === true;

    const fetches = [
      storeApi.dispatch(
        loreRevisionHistory({
          globalArgs: { local: true, remote: false },
          background: true,
          repositoryId,
          branch: branchId,
          path: repositoryPath,
          force: true,
          // Only this branch's own revisions, not parent ancestry.
          onlyBranch: true,
        })
      ),
    ];
    if (!isLocalOnly) {
      fetches.push(
        storeApi.dispatch(
          loreRevisionHistory({
            globalArgs: { local: false, remote: true },
            background: true,
            repositoryId,
            branch: branchId,
            path: repositoryPath,
            force: true,
            onlyBranch: true,
          })
        )
      );
    }

    const results = await Promise.allSettled(fetches);

    if (!anyRevisionFetchUnconfirmed(results)) {
      storeApi.dispatch(pruneStaleBranchRevisions({ repositoryId, branchId }));
    }
  });

  return (next) => (action) => {
    const result = next(action);
    if (loreMarkDirty.pending.match(action)) markDirtyRunsInFlight++;
    if (
      loreMarkDirty.fulfilled.match(action) ||
      loreMarkDirty.rejected.match(action)
    ) {
      markDirtyRunsInFlight = Math.max(0, markDirtyRunsInFlight - 1);
      lastOwnWriteAt = Date.now();
    }
    // A completed repo-wide read also counts: the signal describes an older
    // state, so it has nothing left to contribute. Scoped reads do not — they
    // refreshed only their own paths.
    if (isRepositoryWrite(action) || isCompletedRepoWideRead(action)) {
      lastOwnWriteAt = Date.now();
    }
    return result;
  };
};
