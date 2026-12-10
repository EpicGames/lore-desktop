// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import { openOperation } from "@renderer/observability/operation";
import {
  fromOperationRef,
  toOperationRef,
} from "@renderer/observability/operationRefs";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";

import { anyRevisionFetchUnconfirmed } from "./anyRevisionFetchUnconfirmed";
import { loreBranchMerge } from "../actions/loreBranchMerge";
import { loreRevisionCommit } from "../actions/loreRevisionCommit";
import { loreRevisionHistory } from "../actions/loreRevisionHistory";
import { loreRevisionSync } from "../actions/loreRevisionSync";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import {
  markBranchRevisionsStale,
  pruneStaleBranchRevisions,
} from "../slices/revisionsSlice";

import type { AppDispatch, RootState } from "../store";

// Dispatch promises resolve with the final action, so a failure or
// cancellation arrives as a rejected action.
export function revisionFetchOutcome(
  results: PromiseSettledResult<unknown>[]
): "ok" | "error" | "cancelled" {
  for (const result of results) {
    const error =
      result.status === "rejected"
        ? result.reason
        : loreRevisionHistory.rejected.match(result.value)
          ? result.value.error
          : undefined;
    if (result.status === "rejected" || error !== undefined) {
      return isCancellation(error) ? "cancelled" : "error";
    }
  }
  return "ok";
}

export const refreshRevisionsMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => async (unknownAction) => {
    const action = unknownAction as { type: string; payload: unknown };
    next(action);

    let repositoryId: string | undefined;
    let repositoryPath: string | undefined;
    let branchId: string | null | undefined;
    let writeOperation: string | undefined;

    if (loreRevisionSync.fulfilled.match(action)) {
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId =
        action.meta.arg.branchId ??
        storeApi.getState().branches.selectedBranchId;
      writeOperation = action.meta.arg.operation;
    } else if (loreRevisionCommit.fulfilled.match(action)) {
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId = storeApi.getState().branches.selectedBranchId;
      writeOperation = action.meta.arg.operation;
    } else if (loreBranchMerge.fulfilled.match(action)) {
      // A merge auto-commits, so re-fetch revisions for the new node to appear.
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId = storeApi.getState().branches.selectedBranchId;
    }

    if (repositoryId && repositoryPath && branchId) {
      // Read now: the writer settles its operation once this dispatch returns,
      // after which the ref no longer resolves.
      const operation = openOperation("historyList", "postWrite", {
        cause: fromOperationRef(writeOperation),
      });
      const operationRef = toOperationRef(operation);
      storeApi.dispatch(markBranchRevisionsStale({ repositoryId, branchId }));

      // Local-only repos have no remote; skip the remote fetch (fails on localhost).
      const isLocalOnly = Boolean(
        lastLoadedRepositorySelector(storeApi.getState())?.isLocalOnly
      );

      const fetches = [
        storeApi.dispatch(
          loreRevisionHistory({
            globalArgs: { local: true, remote: false },
            background: true,
            repositoryId,
            branch: branchId,
            path: repositoryPath,
            force: true,
            // Only this branch's own revisions, not inherited parent ancestry.
            onlyBranch: true,
            operation: operationRef,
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
              operation: operationRef,
            })
          )
        );
      }

      const results = await Promise.allSettled(fetches);
      // Off screen, so there is no first paint to wait for.
      operation.settle(revisionFetchOutcome(results));

      if (!anyRevisionFetchUnconfirmed(results)) {
        storeApi.dispatch(
          pruneStaleBranchRevisions({ repositoryId, branchId })
        );
      }
    }
  };
};
