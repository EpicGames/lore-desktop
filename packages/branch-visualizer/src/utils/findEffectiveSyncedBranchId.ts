// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "./isPersonal";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const findEffectiveSyncedBranchId = (
  currentBranchId: string | null,
  lookup: (id: string) => LoreBranchListEntryEventData | undefined
): string | null => {
  if (!currentBranchId) return null;
  const visited = new Set<string>();
  let candidateId: string | undefined = currentBranchId;
  while (candidateId && !visited.has(candidateId)) {
    visited.add(candidateId);
    const entry = lookup(candidateId);
    if (!entry) return null;
    if (!isPersonal(entry)) return candidateId;
    candidateId = entry.stack[0]?.branch;
  }
  return null;
};
