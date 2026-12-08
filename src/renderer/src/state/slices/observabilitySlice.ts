// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { ObservabilityConsentChoice } from "@shared/observability";

// Session-only: main owns the stored consent, so this slice is deliberately
// absent from selectPersistableState.
export interface IObservabilityState {
  remote: boolean;
  choice?: ObservabilityConsentChoice;
  consentDialogOpen: boolean;
  privacyOpen: boolean;
  consentSaveFailed: boolean;
}

export const initialStateValue: IObservabilityState = {
  remote: false,
  consentDialogOpen: false,
  privacyOpen: false,
  consentSaveFailed: false,
};

const observabilitySlice = createSlice({
  name: "observability",
  initialState: initialStateValue,
  reducers: {
    observabilityLoaded(
      state,
      action: PayloadAction<{
        remote: boolean;
        choice?: ObservabilityConsentChoice;
        needsPrompt: boolean;
      }>
    ) {
      const { remote, choice, needsPrompt } = action.payload;
      state.remote = remote;
      state.choice = choice;
      state.consentDialogOpen = remote && needsPrompt;
    },
    consentChosen(state, action: PayloadAction<ObservabilityConsentChoice>) {
      state.choice = action.payload;
      state.consentDialogOpen = false;
    },
    // Main's answer replaces the optimistic choice: a declined confirmation or a
    // failed save leaves the stored value, not the one the user clicked.
    consentPersisted(
      state,
      action: PayloadAction<{
        choice?: ObservabilityConsentChoice;
        saved: boolean;
      }>
    ) {
      state.choice = action.payload.choice;
      state.consentSaveFailed = !action.payload.saved;
    },
    openPrivacySettings(state) {
      state.privacyOpen = true;
    },
    closePrivacySettings(state) {
      state.privacyOpen = false;
    },
  },
});

export const {
  observabilityLoaded,
  consentChosen,
  consentPersisted,
  openPrivacySettings,
  closePrivacySettings,
} = observabilitySlice.actions;

export default observabilitySlice.reducer;
