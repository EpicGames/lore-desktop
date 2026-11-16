// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IRevisionData } from "../../state/slices/revisionsSlice";

export const collectRewoundRevisionIds = (
  tipRevisionId: string | undefined,
  currentRevisionId: string | null,
  branchId: string,
  revisionsById: Record<string, IRevisionData>
): Set<string> => {
  const rewoundIds = new Set<string>();
  if (!tipRevisionId || !currentRevisionId) return rewoundIds;

  let current = revisionsById[tipRevisionId];
  while (
    current &&
    current.revision !== currentRevisionId &&
    current.metadata?.branch === branchId &&
    !rewoundIds.has(current.revision)
  ) {
    rewoundIds.add(current.revision);
    current = revisionsById[current.parent?.[0]];
  }

  return rewoundIds;
};
