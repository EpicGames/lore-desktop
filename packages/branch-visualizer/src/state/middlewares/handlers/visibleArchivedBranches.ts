// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { visibleArchivedBranchesReceived } from "../../slices/branchesSlice";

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
};
