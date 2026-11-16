// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log/renderer";

import { hydrateState } from "./actions/hydrateState";
import { resetState } from "./actions/resetState";

import type { RootState } from "./store";
import type { Dispatch } from "@reduxjs/toolkit";

// Must not reject: boot waits on it before initStore, and the state that broke
// it would otherwise keep the app on the loading screen every launch. A
// middleware can throw after the reducer has already merged the bad state, so
// recovery resets the store rather than trusting it to be untouched.
export const restorePersistedState = async (
  loadState: () => Promise<Partial<RootState>>,
  dispatch: Dispatch
): Promise<void> => {
  try {
    dispatch(hydrateState(await loadState()));
  } catch (error) {
    log.error(
      "[persist] Could not restore saved state; starting with defaults.",
      error
    );
    try {
      await window.api.backupReduxState();
    } catch (backupError) {
      log.error("[persist] Could not back up saved state.", backupError);
    }
    try {
      dispatch(resetState());
    } catch (resetError) {
      // Middlewares run after the reducer, so the store already holds defaults.
      log.error(
        "[persist] A middleware failed on the state reset.",
        resetError
      );
    }
  }
};
