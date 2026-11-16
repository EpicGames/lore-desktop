// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isEmptyOrZeros } from "./isEmptyOrZeros";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const isEmptyArchivedBranch = (
  branch: Pick<LoreBranchListEntryEventData, "latest" | "stack">
): boolean =>
  isEmptyOrZeros(branch.latest) || branch.latest === branch.stack[0]?.revision;
