// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import { setMergingFromBranchName } from "../slices/branchesSlice";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../store";

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

/**
 * Middleware that tracks the source branch when conflicts are detected.
 *
 * When a merge creates conflicts (either from UI or CLI), this middleware:
 * 1. Detects conflicts via flagConflict on status files
 * 2. Checks if revisionMerged is present (non-zero)
 * 3. Looks up the branch name using revisionMergedParentBranch
 * 4. Stores it in branchesSlice.mergingFromBranchName for display
 */
export const conflictBranchTrackingMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    const action = unknownAction as { type: string; payload: unknown };
    next(action);

    if (loreLoadRepository.fulfilled.match(action)) {
      const repository = action.payload as SliceRepository;
      const repositoryId = repository.id;

      const hasConflicts = repository.statusFiles.some(
        (file) => file.flagConflict
      );

      if (!hasConflicts) {
        return;
      }

      const revisionMerged = repository.statusRevision.revisionMerged;

      if (!revisionMerged || revisionMerged === ZERO_HASH) {
        return;
      }

      const state = storeApi.getState();
      const branches = state.branches.list[repositoryId];

      if (!branches) {
        return;
      }

      const branchId = repository.statusRevision.revisionMergedParentBranch;

      let branchName: string | undefined;

      if (branchId && branchId !== ZERO_HASH) {
        const localBranch = Object.values(branches.local || {}).find(
          (b) => b.id === branchId
        );
        if (localBranch) {
          branchName = localBranch.name;
        } else {
          const remoteBranch = Object.values(branches.remote || {}).find(
            (b) => b.id === branchId
          );
          if (remoteBranch) {
            branchName = remoteBranch.name;
          }
        }
      }

      // Fallback: Search for branch whose latest revision matches revisionMerged
      if (!branchName) {
        const localBranchByRevision = Object.values(branches.local || {}).find(
          (b) => b.latest === revisionMerged
        );
        if (localBranchByRevision) {
          branchName = localBranchByRevision.name;
        } else {
          const remoteBranchByRevision = Object.values(
            branches.remote || {}
          ).find((b) => b.latest === revisionMerged);
          if (remoteBranchByRevision) {
            branchName = remoteBranchByRevision.name;
          }
        }
      }

      // Only dispatch if branch name changed
      if (branchName && state.branches.mergingFromBranchName !== branchName) {
        storeApi.dispatch(setMergingFromBranchName(branchName));
      }
    }
  };
};
