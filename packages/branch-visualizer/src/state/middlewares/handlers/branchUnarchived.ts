// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { unlistedBranchResolveRequested } from "../../actions/branchList";
import { selectBranchById } from "../../selectors/selectBranches";
import { archivedBranchCleared } from "../../slices/branchesSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchUnarchived: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_UNARCHIVED) return;

  const { branchId } = platformEvent.data;
  storeApi.dispatch(archivedBranchCleared(branchId));
  const state = storeApi.getState();
  if (isLocalOnlyMode(state) && !selectBranchById(state, branchId)) {
    storeApi.dispatch(
      unlistedBranchResolveRequested({ branchId, source: "list" })
    );
  }
};
