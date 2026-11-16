// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";

import { restorePersistedState } from "./restorePersistedState";
import { initStore } from "./slices/globalSlice";
import { stateLoader, subscribeStatePersist } from "./statePersistor";
import { store } from "./store";
import { getRendererPluginRuntime } from "../plugins/RendererPluginRuntime";

export const bootStore = async (): Promise<void> => {
  // Persistence starts only after restore settles, so a failed restore's
  // backup is taken before the first save replaces the stored row.
  await restorePersistedState(stateLoader, store.dispatch);
  subscribeStatePersist();

  if (window.location.pathname !== config.paths.frontend.error) {
    store.dispatch(initStore());
  }

  // Wires the renderer-side plugin runtime (snapshot hydration, host:*
  // command listener, repository read-bridge). Idempotent.
  void getRendererPluginRuntime().start();
};
