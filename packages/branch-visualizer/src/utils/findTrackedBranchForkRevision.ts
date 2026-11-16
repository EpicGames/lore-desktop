// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "./isPersonal";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const findTrackedBranchForkRevision = (
  currentBranchId: string | null,
  lookup: (id: string) => LoreBranchListEntryEventData | undefined
): string | undefined => {
  const visited = new Set<string>();
  let candidateId: string | undefined = currentBranchId ?? undefined;
  let forkRevision: string | undefined;

  while (candidateId && !visited.has(candidateId)) {
    visited.add(candidateId);
    const entry = lookup(candidateId);
    if (!entry) return undefined;
    if (!isPersonal(entry)) return forkRevision;
    forkRevision = entry.stack[0]?.revision;
    candidateId = entry.stack[0]?.branch;
  }

  return undefined;
};
