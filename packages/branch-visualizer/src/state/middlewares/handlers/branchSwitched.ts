// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { branchInfoRequested } from "../../actions/branchList";
import { selectKnownBranchById } from "../../selectors/selectBranches";
import { setCurrentBranchId } from "../../slices/branchesSlice";
import { setCurrentRevision } from "../../slices/revisionsSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchSwitched: PlatformEventHandler = (event, storeApi) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_SWITCHED) return;

  const state = storeApi.getState();
  const currentBranchId = state.branchesSlice.currentBranchId;
  const targetBranchId = platformEvent.data.branchId;

  if (currentBranchId === targetBranchId) {
    return;
  }

  storeApi.dispatch(setCurrentBranchId(targetBranchId));
  storeApi.dispatch(setCurrentRevision(platformEvent.data.revisionId));

  if (!selectKnownBranchById(state, targetBranchId)) {
    storeApi.dispatch(branchInfoRequested(targetBranchId));
  }
};
