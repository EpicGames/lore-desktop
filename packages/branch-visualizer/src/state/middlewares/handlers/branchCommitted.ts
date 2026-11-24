// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  localOnlyBranchInfoRequested,
  revisionInfoRequested,
  unlistedBranchResolveRequested,
} from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { branchRefreshStarted } from "../../slices/revisionsSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchCommitted: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_COMMITTED) return;

  const state = storeApi.getState();
  const { branchId, revisionId } = platformEvent.data;
  const localRevisions = state.revisionsSlice.list.local[branchId];
  const isActive =
    state.branchesSlice.list.local.some((b) => b.id === branchId) ||
    state.branchesSlice.list.remote.some((b) => b.id === branchId);

  if (isActive && localRevisions?.[revisionId]) {
    return;
  }

  if (isLocalOnlyMode(state)) {
    const isKnown =
      isActive || !!state.branchesSlice.archivedBranches[branchId];
    if (!isKnown) {
      storeApi.dispatch(
        unlistedBranchResolveRequested({ branchId, source: "notify" })
      );
      storeApi.dispatch(revisionInfoRequested({ isCurrentRevision: true }));
      return;
    }
    storeApi.dispatch(
      localOnlyBranchInfoRequested({ branchId, purpose: "refreshCommit" })
    );
  } else {
    storeApi.dispatch(branchInfoRequested(branchId));
  }
  storeApi.dispatch(
    branchRefreshStarted({ branchId, location: LoreBranchLocation.LOCAL })
  );
  storeApi.dispatch(revisionHistoryRequested({ branchId, onlyLocal: true }));

  storeApi.dispatch(revisionInfoRequested({ isCurrentRevision: true }));
};
