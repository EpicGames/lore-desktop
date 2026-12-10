// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { REPOSITORY_WATCH_DEBOUNCE_MS } from "@shared/fs";

import { anyRevisionFetchUnconfirmed } from "./anyRevisionFetchUnconfirmed";
import { revisionFetchOutcome } from "./refreshRevisionsMiddleware";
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

// Optional: an older preload or a test bridge may lack it.
const recordMetaChange = (
  outcome: "received" | "droppedOwnWrite" | "droppedInFlight"
): void => {
  window.api.recordObservability?.({ kind: "metaChange", outcome });
};

// Undefined for a superseded load: supersession already closed the operation.
// Dispatch promises resolve with the final action, so a failure or
// cancellation arrives as a rejected action.
function metaRefreshOutcome(
  load: PromiseSettledResult<unknown>,
  fetches: PromiseSettledResult<unknown>[]
): ReturnType<typeof revisionFetchOutcome> | undefined {
  if (load.status === "rejected") {
    return isCancellation(load.reason) ? "cancelled" : "error";
  }
  if (loreLoadRepository.rejected.match(load.value)) {
    const rejected = load.value as ReturnType<
      typeof loreLoadRepository.rejected
    >;
    if (rejected.payload === "superseded") return undefined;
    return isCancellation(rejected.error) ? "cancelled" : "error";
  }
  return revisionFetchOutcome(fetches);
}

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

  window.api.onRepositoryMetaChange(async (change) => {
    recordMetaChange("received");
    // Our own writes touch .lore too, and each already drives its own refresh.
    // The in-flight flags below cannot catch them: the signal arrives after the
    // action settled, so it is compared against a timestamp instead.
    if (
      markDirtyRunsInFlight > 0 ||
      Date.now() - lastOwnWriteAt < OWN_WRITE_WINDOW_MS
    ) {
      recordMetaChange("droppedOwnWrite");
      return;
    }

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
      recordMetaChange("droppedInFlight");
      return;
    }

    // One operation for the status load and the history fetch, so the load
    // must not settle it on its own.
    const operation = openOperation("backgroundRefresh", "metaChange", {
      metaKinds: change?.kinds,
    });
    const operationRef = toOperationRef(operation);
    const load = storeApi.dispatch(
      loreLoadRepository({
        path: repositoryPath,
        background: true,
        statusArgs: { staged: true, checkDirty: true },
        operation: operationRef,
        operationSettledByCaller: true,
      })
    );

    const repositoryId = repository?.id;
    const branchId = state.branches.selectedBranchId;
    let fetchResults: PromiseSettledResult<unknown>[] = [];
    if (repositoryId && branchId) {
      // A local read starts at the local tip, so on a repo with a server it can't
      // confirm newer server rows; pruning would delete them. Only add rows there.
      const canPrune = repository.isLocalOnly === true;
      if (canPrune) {
        storeApi.dispatch(markBranchRevisionsStale({ repositoryId, branchId }));
      }

      // Local history only: a .lore change is a local event, and a forced remote
      // walk here competed for the repository lock on every signal.
      fetchResults = await Promise.allSettled([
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
            operation: operationRef,
          })
        ),
      ]);

      if (canPrune && !anyRevisionFetchUnconfirmed(fetchResults)) {
        storeApi.dispatch(
          pruneStaleBranchRevisions({ repositoryId, branchId })
        );
      }
    }

    const [loadResult] = await Promise.allSettled([load]);
    const outcome = metaRefreshOutcome(loadResult, fetchResults);
    if (outcome) operation.settle(outcome);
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
