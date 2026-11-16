// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { IResolvedUser } from "../slices/usersSlice";
import type { RootState } from "../store";

export interface ICurrentUser extends IResolvedUser {
  id: string;
}

export const selectCurrentUser = createSelector(
  [
    // Narrowed to the single entry: Immer keeps other users' records
    // reference-stable, so unrelated user info never recomputes this.
    (state: RootState) =>
      state.usersSlice.currentUserId
        ? state.usersSlice.list[state.usersSlice.currentUserId]
        : undefined,
    (state: RootState) => state.usersSlice.currentUserId,
  ],
  (user, currentUserId): ICurrentUser | null => {
    if (currentUserId && user) {
      return { ...user, id: currentUserId };
    }
    return null;
  }
);
