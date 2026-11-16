// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { selectPersistableState } from "./selectPersistableState";

import type { RootState } from "./store";

// Only the slices hydration can have written are reset. The rest (router, and
// whatever was dispatched while the restore was pending) is live state the bad
// row never touched. The key list comes from the selector so the two can't
// drift apart.
export const resetPersistedSlices = (
  state: RootState,
  defaults: RootState
): RootState => {
  const next: Record<string, unknown> = { ...state };
  for (const key of Object.keys(selectPersistableState(defaults))) {
    next[key] = defaults[key as keyof RootState];
  }
  return next as RootState;
};
