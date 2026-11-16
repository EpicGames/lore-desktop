// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type {
  LoreBranchInfoEventData,
  LoreBranchListEntryEventData,
} from "@lore-vcs/sdk/types/events";

export const isDefault = (
  branch?:
    | LoreBranchListEntryEventData
    | IBranchListEntry
    | LoreBranchInfoEventData
): boolean => {
  return branch?.name === "main" || branch?.name === "master";
};
