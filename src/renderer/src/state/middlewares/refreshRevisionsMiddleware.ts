// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";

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

export const refreshRevisionsMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => async (unknownAction) => {
    const action = unknownAction as { type: string; payload: unknown };
    next(action);

    let repositoryId: string | undefined;
    let repositoryPath: string | undefined;
    let branchId: string | null | undefined;

    if (loreRevisionSync.fulfilled.match(action)) {
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId =
        action.meta.arg.branchId ??
        storeApi.getState().branches.selectedBranchId;
    } else if (loreRevisionCommit.fulfilled.match(action)) {
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId = storeApi.getState().branches.selectedBranchId;
    } else if (loreBranchMerge.fulfilled.match(action)) {
      // A merge auto-commits, so re-fetch revisions for the new node to appear.
      repositoryId = action.meta.arg.repositoryId;
      repositoryPath = action.meta.arg.repositoryPath;
      branchId = storeApi.getState().branches.selectedBranchId;
    }

    if (repositoryId && repositoryPath && branchId) {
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
        storeApi.dispatch(
          pruneStaleBranchRevisions({ repositoryId, branchId })
        );
      }
    }
  };
};
