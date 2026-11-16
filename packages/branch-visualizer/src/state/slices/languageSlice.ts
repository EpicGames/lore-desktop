// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface ILanguageSliceState {
  language: string;
  locale: string;
  received: boolean;
}

const initialState: ILanguageSliceState = {
  language: "en",
  locale: "en",
  received: false,
};

export const languageSlice = createSlice({
  name: "languageSlice",
  initialState,
  reducers: {
    setLanguage: (
      state,
      action: PayloadAction<{ language: string; locale: string }>
    ) => {
      state.language = action.payload.language;
      state.locale = action.payload.locale;
      state.received = true;
    },
  },
});

export const { setLanguage } = languageSlice.actions;
export default languageSlice.reducer;
