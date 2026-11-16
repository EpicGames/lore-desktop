// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { findEffectiveSyncedBranchId } from "../../utils/findEffectiveSyncedBranchId";
import { branchListRequested } from "../actions/branchList";
import { revealArchivedBranches } from "../slices/branchesSlice";

import type { RootState } from "../store";
import type {
  Dispatch,
  MiddlewareAPI,
  ThunkMiddleware,
} from "@reduxjs/toolkit";

const lookupBranch =
  (branchesSlice: RootState["branchesSlice"]) => (id: string) =>
    branchesSlice.list.local.find((b) => b.id === id) ??
    branchesSlice.list.remote.find((b) => b.id === id) ??
    branchesSlice.archivedBranches[id];

export const createAutoRevealMiddleware =
  (): ThunkMiddleware<RootState> =>
  (storeApi: MiddlewareAPI<Dispatch, RootState>) => {
    const autoRevealedBranchIdsCache: Set<string> = new Set();

    return (next) => (action) => {
      const preState = storeApi.getState().branchesSlice;
      const result = next(action);

      if (branchListRequested.match(action)) {
        autoRevealedBranchIdsCache.clear();
        return result;
      }

      const postState = storeApi.getState().branchesSlice;

      if (preState.archivedBranches !== postState.archivedBranches) {
        for (const id of Object.keys(preState.archivedBranches)) {
          if (!postState.archivedBranches[id]) {
            autoRevealedBranchIdsCache.delete(id);
          }
        }
      }

      const tracked =
        preState.currentBranchId !== postState.currentBranchId ||
        preState.archivedBranches !== postState.archivedBranches ||
        preState.list !== postState.list;
      if (!tracked) return result;

      if (!postState.currentBranchId) return result;
      const syncedBranchId = findEffectiveSyncedBranchId(
        postState.currentBranchId,
        lookupBranch(postState)
      );
      if (!syncedBranchId) return result;
      if (autoRevealedBranchIdsCache.has(syncedBranchId)) return result;
      if (!postState.archivedBranches[syncedBranchId]) return result;
      const inActiveList =
        postState.list.local.some((b) => b.id === syncedBranchId) ||
        postState.list.remote.some((b) => b.id === syncedBranchId);
      if (inActiveList) return result;

      autoRevealedBranchIdsCache.add(syncedBranchId);
      storeApi.dispatch(
        revealArchivedBranches({ branchIds: [syncedBranchId] })
      );

      return result;
    };
  };
