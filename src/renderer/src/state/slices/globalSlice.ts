// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface IInitialStateType {
  storeInitialized: boolean;
  settings: Record<string, unknown>;
  migrationVersion: number;
  lastUsedRepositoryLocation: string | null;
  // Org/Personal are auth-only concepts, hidden by default so the public build
  // shows a flat All + Favorites sidebar. An internal plugin flips this on to
  // restore those sections for authed remotes.
  showOrgAndPersonalSections: boolean;
}

export const initialState: IInitialStateType = {
  storeInitialized: false,
  settings: {},
  migrationVersion: 0,
  lastUsedRepositoryLocation: null,
  showOrgAndPersonalSections: false,
};

const globalSlice = createSlice({
  name: "globalSlice",
  initialState,
  reducers: {
    initStore(state) {
      state.storeInitialized = true;
    },
    setMigrationVersion(state, action: PayloadAction<number>) {
      state.migrationVersion = action.payload;
    },
    setLastUsedRepositoryLocation(state, action: PayloadAction<string>) {
      state.lastUsedRepositoryLocation = action.payload;
    },
    setShowOrgAndPersonalSections(state, action: PayloadAction<boolean>) {
      state.showOrgAndPersonalSections = action.payload;
    },
  },
});

export const {
  initStore,
  setMigrationVersion,
  setLastUsedRepositoryLocation,
  setShowOrgAndPersonalSections,
} = globalSlice.actions;
export default globalSlice.reducer;
