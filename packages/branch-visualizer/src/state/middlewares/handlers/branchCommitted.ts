// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  revisionInfoRequested,
} from "../../actions/branchList";
import { revisionHistoryRequested } from "../../actions/revisionHistory";
import { branchRefreshStarted } from "../../slices/revisionsSlice";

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

  storeApi.dispatch(branchInfoRequested(branchId));

  storeApi.dispatch(
    branchRefreshStarted({ branchId, location: LoreBranchLocation.LOCAL })
  );
  storeApi.dispatch(revisionHistoryRequested({ branchId, onlyLocal: true }));

  storeApi.dispatch(revisionInfoRequested({ isCurrentRevision: true }));
};
