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
import { selectBranchById } from "../../selectors/selectBranches";
import { branchRefreshStarted } from "../../slices/revisionsSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchCreated: PlatformEventHandler = (event, storeApi) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_CREATED) return;

  const state = storeApi.getState();
  const { branchId } = platformEvent.data;
  const existingBranch = selectBranchById(state, branchId);

  if (existingBranch) {
    return;
  }

  const isRestoring = !!state.branchesSlice.archivedBranches[branchId];

  if (isLocalOnlyMode(state)) {
    if (!isRestoring) {
      storeApi.dispatch(
        unlistedBranchResolveRequested({ branchId, source: "notify" })
      );
      return;
    }
    storeApi.dispatch(
      localOnlyBranchInfoRequested({ branchId, purpose: "restore" })
    );
    return;
  } else {
    if (isRestoring) {
      storeApi.dispatch(branchMarkedRestorationPending(branchId));
    }
    storeApi.dispatch(branchInfoRequested(branchId));
  }

  storeApi.dispatch(
    branchRefreshStarted({ branchId, location: LoreBranchLocation.REMOTE })
  );
  storeApi.dispatch(revisionHistoryRequested({ branchId, onlyRemote: true }));
};
