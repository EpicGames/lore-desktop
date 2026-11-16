// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export const currentUserInfoRequested = createAction<undefined, string>(
  "auth/currentUserInfo"
);

export type CurrentUserInfoRequestedType = ReturnType<typeof userInfoRequested>;

export const userInfoRequested = createAction<
  {
    userIds: string[];
  },
  string
>("auth/userInfo");

export type UserInfoRequestedType = ReturnType<typeof userInfoRequested>;
