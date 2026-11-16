// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared ownership for the repository-view modal: it mounts from several
// uncoordinated entry points, each with its own local isOpen state. ownerId
// is whichever instance currently holds it open; anyone else's request is
// declined rather than opening a second instance. See
// useSingleRepositoryViewModalInstance.

import { createSlice } from "@reduxjs/toolkit";

import type { PayloadAction } from "@reduxjs/toolkit";

export interface RepositoryViewModalState {
  ownerId: string | null;
}

export const initialState: RepositoryViewModalState = {
  ownerId: null,
};

const repositoryViewModalSlice = createSlice({
  name: "repositoryViewModal",
  initialState,
  reducers: {
    // No-op when someone else already owns it — first requester wins.
    claimRepositoryViewModal(state, action: PayloadAction<string>) {
      if (state.ownerId === null) state.ownerId = action.payload;
    },
    // Only clears if the caller is still the current owner, so a stale
    // release can't clobber a newer claim.
    releaseRepositoryViewModal(state, action: PayloadAction<string>) {
      if (state.ownerId === action.payload) state.ownerId = null;
    },
  },
});

export const { claimRepositoryViewModal, releaseRepositoryViewModal } =
  repositoryViewModalSlice.actions;
export default repositoryViewModalSlice.reducer;
