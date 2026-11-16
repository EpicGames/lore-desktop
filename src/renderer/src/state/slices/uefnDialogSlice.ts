// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

export interface IUefnDialogState {
  open: boolean;
}

export const initialState: IUefnDialogState = {
  open: false,
};

const uefnDialogSlice = createSlice({
  name: "uefnDialogSlice",
  initialState,
  reducers: {
    openUefnDialog: (state) => {
      state.open = true;
    },
    closeUefnDialog: (state) => {
      state.open = false;
    },
  },
});

export const { openUefnDialog, closeUefnDialog } = uefnDialogSlice.actions;

export default uefnDialogSlice.reducer;
