// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { PayloadAction } from "@reduxjs/toolkit";

export interface IInitialStateType {
  list: {
    [remoteId: string]: string | null;
  };
}

export const initialState: IInitialStateType = {
  list: {},
};

const authSlice = createSlice({
  name: "authSlice",
  initialState,
  reducers: {
    authSuccessful(
      state,
      action: PayloadAction<{
        remoteId: string;
        token: string;
      }>
    ) {
      state.list[action.payload.remoteId] = action.payload.token;
    },
  },
});

export const { authSuccessful } = authSlice.actions;
export default authSlice.reducer;
