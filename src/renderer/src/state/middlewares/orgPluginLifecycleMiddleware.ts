// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Clears plugin-supplied org data when the supplying plugin disables or
// uninstalls mid-session. Skips dev reloads ("reason: reload") — the
// renderer keeps the previous registration live until the replacement
// succeeds, so clearing here would flash the sections off and on every save.
//
// Covers only a plugin deactivating this session; one removed while the app
// was closed never fires this event (see selectPersistableState.ts).

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";

import { setShowOrgAndPersonalSections } from "../slices/globalSlice";
import { clearOrganizations } from "../slices/orgsSlice";

import type { AppDispatch, RootState } from "../store";

// Matched by type string: the runtime dispatches this as a plain object,
// not createAction (same pattern as pluginContributionsSlice.ts).
const PLUGIN_DEACTIVATED_ACTION_TYPE = "plugins/deactivated";

interface PluginDeactivatedPayloadShape {
  pluginId: string;
  reason?: string;
}

export const orgPluginLifecycleMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    const action = unknownAction as { type: string; payload?: unknown };
    next(action);

    if (action.type !== PLUGIN_DEACTIVATED_ACTION_TYPE) return;

    const payload = action.payload as PluginDeactivatedPayloadShape;
    if (payload.reason === "reload") return;

    const { supplyingPluginId } = storeApi.getState().orgs;
    if (supplyingPluginId !== payload.pluginId) return;

    storeApi.dispatch(clearOrganizations());
    storeApi.dispatch(setShowOrgAndPersonalSections(false));
  };
};
