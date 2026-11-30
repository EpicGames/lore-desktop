// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import { repositoryStateRemoved } from "../actions/repositoryState";

import type { UserInfoMetadata } from "../actions/loreUserInfo";
import type { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import type { LoreEventTagLoreEventMap } from "@lore-vcs/sdk/types/events";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { CorrelatedEvent } from "@shared/invoke";

export type ResolvedUsers = {
  [userId: string]: {
    name: string;
  };
};

export interface IInitialStateType {
  list: {
    [repositoryId: string]: ResolvedUsers;
  };
}

export const initialState: IInitialStateType = {
  list: {},
};

const usersSlice = createSlice({
  name: "usersSlice",
  initialState,
  reducers: {
    loreUserInfoEntry: (
      state,
      action: PayloadAction<
        CorrelatedEvent<
          LoreEventTagLoreEventMap[LoreEventTag.AUTH_USER_INFO],
          UserInfoMetadata
        >
      >
    ) => {
      state.list[action.payload.metadata.repositoryId] ??= {};
      const repoUsers = state.list[action.payload.metadata.repositoryId];

      const { event } = action.payload;

      repoUsers[event.data.id] = {
        name: event.data.name,
      };
    },
  },
  extraReducers(builder) {
    builder.addCase(repositoryStateRemoved, (state, action) => {
      delete state.list[action.payload.repositoryId];
    });
  },
});

export const { loreUserInfoEntry } = usersSlice.actions;
export default usersSlice.reducer;
