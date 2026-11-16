// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { LinkProps } from "@epicgames/eds-react";
import type { StatusVariants } from "@epicgames/eds-react/dist/AlertBanner/AlertBanner.css";
import type { PayloadAction, WritableDraft } from "@reduxjs/toolkit";
import type { ReactElement, ReactNode } from "react";

export interface IAlertBanner {
  id: string;
  status: StatusVariants;
  message: ReactNode;
  link?: ReactElement<LinkProps>;
  autoDismissMs?: number;
}

export interface IInitialStateType {
  alerts: IAlertBanner[];
}

export const initialState: IInitialStateType = {
  alerts: [],
};

const AlertBannersSlice = createSlice({
  name: "alertBannersSlice",
  initialState,
  reducers: {
    addAlertBanner: (state, action: PayloadAction<IAlertBanner>) => {
      if (!state.alerts.some((alert) => alert.id === action.payload.id)) {
        state.alerts.push(action.payload as WritableDraft<IAlertBanner>);
      }
    },
    removeAlertBanner: (state, action: PayloadAction<string>) => {
      state.alerts = state.alerts.filter(
        (alert) => alert.id !== action.payload
      );
    },
    clearAllAlerts: (state) => {
      state.alerts = [];
    },
  },
});

export const { addAlertBanner, removeAlertBanner, clearAllAlerts } =
  AlertBannersSlice.actions;
export default AlertBannersSlice.reducer;
