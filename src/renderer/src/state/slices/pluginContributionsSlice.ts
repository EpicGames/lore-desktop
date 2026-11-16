// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { PluginTrust } from "@lore-vcs/desktop-plugins-sdk";
import type { PayloadAction } from "@reduxjs/toolkit";

// `bySlot` is deleted. Page contributions live in the
// contribution registry (not Redux). This slice retains only
// trust tracking and the sequence counter for ordering tiebreaks.
export interface IPluginContributionsState {
  // Per-plugin manifest trust tier; read by UI to mark unsigned plugins.
  trustByPluginId: Record<string, PluginTrust>;
}

export const initialState: IPluginContributionsState = {
  trustByPluginId: {},
};

// The runtime dispatches these as plain objects (not createAction), so the
// slice matches them by type string in extraReducers rather than importing
// a typed action factory across the runtime/slice boundary.
const PLUGIN_ACTIVATED_ACTION_TYPE = "plugins/activated";
const PLUGIN_DEACTIVATED_ACTION_TYPE = "plugins/deactivated";

interface PluginActivatedPayloadShape {
  pluginId: string;
  trust: PluginTrust;
}

interface PluginDeactivatedPayloadShape {
  pluginId: string;
}

const pluginContributionsSlice = createSlice({
  name: "pluginContributionsSlice",
  initialState,
  reducers: {},
  extraReducers(builder) {
    // Match the runtime's plain-object activation/deactivation actions.
    builder.addMatcher(
      (action: unknown): action is PayloadAction<PluginActivatedPayloadShape> =>
        (action as { type?: string } | null)?.type ===
        PLUGIN_ACTIVATED_ACTION_TYPE,
      (state, action) => {
        const { pluginId, trust } = action.payload;
        state.trustByPluginId[pluginId] = trust;
      }
    );
    builder.addMatcher(
      (
        action: unknown
      ): action is PayloadAction<PluginDeactivatedPayloadShape> =>
        (action as { type?: string } | null)?.type ===
        PLUGIN_DEACTIVATED_ACTION_TYPE,
      (state, action) => {
        const { pluginId } = action.payload;
        delete state.trustByPluginId[pluginId];
      }
    );
  },
});

export default pluginContributionsSlice.reducer;
