// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BranchCategory } from "../types/types";

import type { IBranchListEntry } from "../state/selectors/selectBranches";
import type {
  LoreBranchInfoEventData,
  LoreBranchListEntryEventData,
} from "@lore-vcs/sdk/types/events";

export const isPersonal = (
  branch?:
    | LoreBranchListEntryEventData
    | IBranchListEntry
    | LoreBranchInfoEventData
): boolean => {
  return branch?.category === BranchCategory.PERSONAL;
};
