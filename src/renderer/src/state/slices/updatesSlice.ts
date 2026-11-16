// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { PayloadAction } from "@reduxjs/toolkit";
import type { ChangelogEntry, UpdateStatus } from "@shared/autoUpdater";

export interface IUpdatesState {
  modal: {
    open: boolean;
  };
  currentVersion: string;
  updateStatus: UpdateStatus;
  isCheckingForUpdates: boolean;
  changelog: ChangelogEntry[];
}

export const initialStateValue: IUpdatesState = {
  modal: {
    open: false,
  },
  currentVersion: "",
  updateStatus: { status: "idle" },
  isCheckingForUpdates: false,
  changelog: [],
};

const updatesSlice = createSlice({
  name: "updates",
  initialState: initialStateValue,
  reducers: {
    openUpdatesModal: (state) => {
      state.modal.open = true;
    },
    closeUpdatesModal: (state) => {
      state.modal.open = false;
    },
    setCurrentVersion: (state, action: PayloadAction<string>) => {
      state.currentVersion = action.payload;
    },
    setUpdateStatus: (state, action: PayloadAction<UpdateStatus>) => {
      state.updateStatus = action.payload;
      state.isCheckingForUpdates = action.payload.status === "checking";
    },
    setIsCheckingForUpdates: (state, action: PayloadAction<boolean>) => {
      state.isCheckingForUpdates = action.payload;
    },
    setChangelog: (state, action: PayloadAction<ChangelogEntry[]>) => {
      state.changelog = action.payload;
    },
  },
});

export const {
  openUpdatesModal,
  closeUpdatesModal,
  setCurrentVersion,
  setUpdateStatus,
  setIsCheckingForUpdates,
  setChangelog,
} = updatesSlice.actions;

export default updatesSlice.reducer;
