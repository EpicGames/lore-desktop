// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { LoreAuthUserInfoEventData } from "@lore-vcs/sdk/types/events";
import type { PayloadAction } from "@reduxjs/toolkit";

export interface IResolvedUser {
  name: string;
  isUnresolved?: boolean;
}

export interface IUserInfoPayload extends LoreAuthUserInfoEventData {
  isUnresolved?: boolean;
}

export interface IInitialStateType {
  list: {
    [userId: string]: IResolvedUser;
  };
  currentUserId: null | string;
}
export const initialState: IInitialStateType = {
  list: Object.create(null),
  currentUserId: null,
};
const usersSlice = createSlice({
  name: "usersSlice",
  initialState,
  reducers: {
    loreUserInfoEntry: (state, action: PayloadAction<IUserInfoPayload>) => {
      state.list ??= Object.create(null);
      const { id, name, isUnresolved } = action.payload;
      state.list[id] = { name, isUnresolved };
    },
    setCurrentUserId: (
      state,
      action: PayloadAction<LoreAuthUserInfoEventData>
    ) => {
      const currentUserId = action.payload.id;
      if (currentUserId) {
        state.currentUserId = currentUserId;
      }
    },
  },
});
export const { loreUserInfoEntry, setCurrentUserId } = usersSlice.actions;
export default usersSlice.reducer;
