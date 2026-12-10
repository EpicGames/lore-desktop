// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

// Session-only UI flag; main owns the stored performance settings.
export interface IPerformanceSettingsState {
  modalOpen: boolean;
}

const initialStateValue: IPerformanceSettingsState = {
  modalOpen: false,
};

const performanceSettingsSlice = createSlice({
  name: "performanceSettings",
  initialState: initialStateValue,
  reducers: {
    openPerformanceSettings(state) {
      state.modalOpen = true;
    },
    closePerformanceSettings(state) {
      state.modalOpen = false;
    },
  },
});

export const { openPerformanceSettings, closePerformanceSettings } =
  performanceSettingsSlice.actions;

export default performanceSettingsSlice.reducer;
