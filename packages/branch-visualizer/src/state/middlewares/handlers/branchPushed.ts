// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  branchMarkedRestorationPending,
  localOnlyBranchInfoRequested,
  unlistedBranchResolveRequested,
} from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { branchRefreshStarted } from "../../slices/revisionsSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchPushed: PlatformEventHandler = (event, storeApi) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_PUSHED) return;

  const state = storeApi.getState();
  const { branchId, revisionId } = platformEvent.data;
  const remoteRevisions = state.revisionsSlice.list.remote[branchId];
  const isActive =
    state.branchesSlice.list.local.some((b) => b.id === branchId) ||
    state.branchesSlice.list.remote.some((b) => b.id === branchId);
  const isArchived = !!state.branchesSlice.archivedBranches[branchId];

  // Idempotent skip: we already know this push for an active branch.
  if (isActive && remoteRevisions?.[revisionId]) {
    return;
  }

  if (isLocalOnlyMode(state)) {
    if (!isActive && !isArchived) {
      storeApi.dispatch(
        unlistedBranchResolveRequested({ branchId, source: "notify" })
      );
      return;
    }
    storeApi.dispatch(
      localOnlyBranchInfoRequested({
        branchId,
        purpose: isArchived ? "restore" : "refreshPush",
      })
    );
    if (isArchived) return;
  } else {
    if (isArchived) {
      storeApi.dispatch(branchMarkedRestorationPending(branchId));
    }
    storeApi.dispatch(branchInfoRequested(branchId));
  }

  storeApi.dispatch(
    branchRefreshStarted({ branchId, location: LoreBranchLocation.REMOTE })
  );
  storeApi.dispatch(revisionHistoryRequested({ branchId, onlyRemote: true }));
};
