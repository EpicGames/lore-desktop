// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { unlistedBranchResolveRequested } from "../../actions/branchList";
import { visibleArchivedBranchesReceived } from "../../slices/branchesSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleVisibleArchivedBranches: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.VISIBLE_ARCHIVED_BRANCHES)
    return;

  storeApi.dispatch(
    visibleArchivedBranchesReceived({
      branchIds: platformEvent.data.archivedBranchIds,
    })
  );

  const state = storeApi.getState();
  if (
    !isLocalOnlyMode(state) ||
    !state.revisionsSlice.branchListEndedLocations.local
  ) {
    return;
  }
  const listed = new Set(state.branchesSlice.list.local.map((b) => b.id));
  for (const branchId of state.branchesSlice.pendingVisibleArchivedBranchIds) {
    if (listed.has(branchId)) continue;
    storeApi.dispatch(
      unlistedBranchResolveRequested({ branchId, source: "list" })
    );
  }
};
