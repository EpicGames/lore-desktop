// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PERSISTED_SLICE_KEYS } from "@shared/reduxStateSlices";

import type { RootState } from "./store";

// Only the slices hydration can have written are reset. The rest (router, and
// whatever was dispatched while the restore was pending) is live state the bad
// row never touched. The keys are the ones persistedSliceSelectors is checked
// against, so the two can't drift apart.
export const resetPersistedSlices = (
  state: RootState,
  defaults: RootState
): RootState => {
  const next: Record<string, unknown> = { ...state };
  for (const key of PERSISTED_SLICE_KEYS) {
    next[key] = defaults[key];
  }
  return next as RootState;
};
