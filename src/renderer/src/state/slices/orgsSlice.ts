// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface IInitialStateType {
  // Organizations the signed-in user can see, supplied by the org plugin's
  // org.setOrganizations command. Null = plugin never reported; [] = reported
  // zero orgs. Consumers must branch on null, not emptiness, to fall back
  // correctly (see currentUserOrgNameSelector.ts).
  organizations: string[] | null;
  // The signed-in user's own org name, as resolved by the org plugin from
  // an authed remote (authv2). Null until the plugin supplies it.
  currentUserOrgName: string | null;
  // Plugin id that last called org.setOrganizations — lets
  // orgPluginLifecycleMiddleware scope cleanup to that plugin's exit only.
  supplyingPluginId: string | null;
}

export const initialState: IInitialStateType = {
  organizations: null,
  currentUserOrgName: null,
  supplyingPluginId: null,
};

const orgsSlice = createSlice({
  name: "orgsSlice",
  initialState,
  reducers: {
    setOrganizations(
      state,
      action: PayloadAction<{
        organizations: string[];
        currentUserOrgName: string | null;
        supplyingPluginId: string | null;
      }>
    ) {
      state.organizations = action.payload.organizations;
      state.currentUserOrgName = action.payload.currentUserOrgName;
      state.supplyingPluginId = action.payload.supplyingPluginId;
    },
    clearOrganizations(state) {
      state.organizations = null;
      state.currentUserOrgName = null;
      state.supplyingPluginId = null;
    },
  },
});

export const { setOrganizations, clearOrganizations } = orgsSlice.actions;
export default orgsSlice.reducer;
