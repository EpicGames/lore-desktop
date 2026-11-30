// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { isLocalOnlyMode } from "./localOnlyBranchInfo";
import { isEmptyArchivedBranch } from "../../utils/isEmptyArchivedBranch";
import { archivedBranchesVisibilityChanged } from "../actions/archiveVisibility";
import { revisionHistoryRequested } from "../actions/revisionHistory";
import { selectRevealedArchivedBranchIds } from "../selectors/selectRevealedArchivedBranchIds";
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
    const prevState = storeApi.getState();
    const prevRevealed = prevState.branchesSlice.revealedArchivedBranchIds;
    const prevEffective = selectRevealedArchivedBranchIds(prevState);
    const result = next(action);
    const nextState = storeApi.getState();
    const nextRevealed = nextState.branchesSlice.revealedArchivedBranchIds;
    const nextEffective = selectRevealedArchivedBranchIds(nextState);

    if (prevRevealed !== nextRevealed) {
      const nextArchived = nextState.branchesSlice.archivedBranches;
      const prevSet = new Set(prevRevealed);
      const nextSet = new Set(nextRevealed);
      const hidden = prevRevealed.filter(
        (id) => !nextSet.has(id) && nextArchived[id] !== undefined
      );
      const shown = nextRevealed.filter((id) => !prevSet.has(id));
      const isSyncRestore =
        visibleArchivedBranchesReceived.match(action) ||
        archivedBranchInfoReceived.match(action);

      if (!isSyncRestore && (hidden.length > 0 || shown.length > 0)) {
        storeApi.dispatch(archivedBranchesVisibilityChanged({ hidden, shown }));
      }
    }

    if (prevEffective === nextEffective) {
      return result;
    }

    const prevEffectiveSet = new Set(prevEffective);
    const walked = nextEffective.filter((id) => !prevEffectiveSet.has(id));
    const { archivedBranches } = nextState.branchesSlice;
    for (const branchId of walked) {
      const meta = archivedBranches[branchId];
      if (!meta || isEmptyArchivedBranch(meta)) continue;
      const walkLocal =
        isLocalOnlyMode(nextState) &&
        meta.location === LoreBranchLocation.LOCAL;
      storeApi.dispatch(
        revisionHistoryRequested({
          branchId,
          revisionId: meta.latest,
          ...(walkLocal ? { onlyLocal: true } : { onlyRemote: true }),
        })
      );
    }

    return result;
  };
