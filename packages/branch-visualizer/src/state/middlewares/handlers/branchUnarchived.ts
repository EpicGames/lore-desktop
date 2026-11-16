// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { archivedBranchCleared } from "../../slices/branchesSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleBranchUnarchived: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.BRANCH_UNARCHIVED) return;

  storeApi.dispatch(archivedBranchCleared(platformEvent.data.branchId));
};
