// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Flushes redux_state immediately on either edge of a pending view apply
// (ref 25924), instead of subscribeStatePersist's regular 1s-debounced
// write — a quit right after Apply, or right as the sync settles, must not
// race that debounce.

import {
  clearPendingViewApply,
  setPendingViewApply,
} from "../slices/pendingViewApplySlice";
import { statePersist } from "../statePersistor";

import type { AppDispatch, RootState } from "../store";
import type {
  Middleware,
  MiddlewareAPI,
  UnknownAction,
} from "@reduxjs/toolkit";

export const pendingViewApplyPersistMiddleware: Middleware =
  (_storeApi: MiddlewareAPI<AppDispatch, RootState>) =>
  (next) =>
  (unknownAction) => {
    next(unknownAction);

    const action = unknownAction as UnknownAction;
    if (
      setPendingViewApply.match(action) ||
      clearPendingViewApply.match(action)
    ) {
      void statePersist();
    }
  };
