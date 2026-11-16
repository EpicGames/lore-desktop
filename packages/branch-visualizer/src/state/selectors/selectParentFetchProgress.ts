// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

// Progress for the parent-backfill tail: hundreds of single-hash walks that keep
// running long after the initial-load pill would otherwise go quiet. The
// denominator is frozen for one burst and resets once the last fetch settles.
export const selectParentFetchProgress = createSelector(
  [
    (state: RootState) => state.revisionsSlice.parentFetchPending,
    (state: RootState) => state.revisionsSlice.parentFetchTotal,
  ],
  (pending, total) => ({
    pending: Object.keys(pending).length,
    total,
  })
);
