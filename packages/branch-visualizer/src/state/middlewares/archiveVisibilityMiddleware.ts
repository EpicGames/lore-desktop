// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isLocalOnlyMode } from "./localOnlyBranchInfo";
import { isEmptyArchivedBranch } from "../../utils/isEmptyArchivedBranch";
import { archivedBranchesVisibilityChanged } from "../actions/archiveVisibility";
import { revisionHistoryRequested } from "../actions/revisionHistory";
import {
  archivedBranchInfoReceived,
  visibleArchivedBranchesReceived,
} from "../slices/branchesSlice";

import type { RootState } from "../store";
import type {
  Dispatch,
  MiddlewareAPI,
  ThunkMiddleware,
} from "@reduxjs/toolkit";

export const createArchiveVisibilityMiddleware =
  (): ThunkMiddleware<RootState> =>
  (storeApi: MiddlewareAPI<Dispatch, RootState>) =>
  (next) =>
  (action) => {
    const prevRevealed =
      storeApi.getState().branchesSlice.revealedArchivedBranchIds;
    const result = next(action);
    const nextRevealed =
      storeApi.getState().branchesSlice.revealedArchivedBranchIds;

    if (prevRevealed === nextRevealed) {
      return result;
    }

    const nextArchived = storeApi.getState().branchesSlice.archivedBranches;
    const prevSet = new Set(prevRevealed);
    const nextSet = new Set(nextRevealed);
    const hidden = prevRevealed.filter(
      (id) => !nextSet.has(id) && nextArchived[id] !== undefined
    );
    const shown = nextRevealed.filter((id) => !prevSet.has(id));

    if (hidden.length === 0 && shown.length === 0) {
      return result;
    }

    // Sync-restore comes from the host; echoing would ping-pong the state.
    const isSyncRestore =
      visibleArchivedBranchesReceived.match(action) ||
      archivedBranchInfoReceived.match(action);

    if (!isSyncRestore) {
      storeApi.dispatch(archivedBranchesVisibilityChanged({ hidden, shown }));
    }

    if (shown.length > 0) {
      const { archivedBranches } = storeApi.getState().branchesSlice;
      for (const branchId of shown) {
        const meta = archivedBranches[branchId];
        if (!meta || isEmptyArchivedBranch(meta)) continue;
        const walkLocal =
          isLocalOnlyMode(storeApi.getState()) &&
          meta.location === LoreBranchLocation.LOCAL;
        storeApi.dispatch(
          revisionHistoryRequested({
            branchId,
            revisionId: meta.latest,
            ...(walkLocal ? { onlyLocal: true } : { onlyRemote: true }),
          })
        );
      }
    }

    return result;
  };
