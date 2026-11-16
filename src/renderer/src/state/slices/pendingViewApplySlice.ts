// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Durable record of a view-apply in flight (ref 25924). applyRepositoryView
// sets this before revisionSync and clears it once the sync settles either
// way. Persisted and flushed immediately (pendingViewApplyPersistMiddleware),
// not on the usual 1s debounce — a quit mid-sync needs it on disk sooner.
//
// Keyed by repository path, not repositoryId: two local clones share an id
// (repositoryViewSlice's doc comment), only the path tells them apart.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { RepositoryView } from "./repositoryViewSlice";

export interface PendingViewApply {
  repositoryPath: string;
  repositoryId: string;
  view: RepositoryView;
}

export interface PendingViewApplyState {
  pending: PendingViewApply | null;
}

export const initialState: PendingViewApplyState = {
  pending: null,
};

const pendingViewApplySlice = createSlice({
  name: "pendingViewApply",
  initialState,
  reducers: {
    setPendingViewApply(state, action: PayloadAction<PendingViewApply>) {
      state.pending = action.payload;
    },
    // Unconditional, unlike repositoryViewModalSlice's owner-checked
    // release — only one apply is ever in flight (the modal disables every
    // control while isApplying), so there's no stale-clear risk here.
    clearPendingViewApply(state) {
      state.pending = null;
    },
  },
});

export const { setPendingViewApply, clearPendingViewApply } =
  pendingViewApplySlice.actions;
export default pendingViewApplySlice.reducer;
