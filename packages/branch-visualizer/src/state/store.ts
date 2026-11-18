// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  combineReducers,
  configureStore,
  type Middleware,
} from "@reduxjs/toolkit";

import { frameBatchedNotificationsEnhancer } from "./frameBatchedNotifications";
import { createDebugMiddleware } from "../debug/eventHistory";
import { instrumentIpcProvider } from "../debug/instrumentIpcProvider";
import { createArchiveVisibilityMiddleware } from "./middlewares/archiveVisibilityMiddleware";
import { createAutoRevealMiddleware } from "./middlewares/autoRevealMiddleware";
import { createIPCMiddleware } from "./middlewares/ipcMiddleware";
import { createUserResolutionMiddleware } from "./middlewares/userResolutionMiddleware";
import branchesSlice from "./slices/branchesSlice";
import filtersSlice from "./slices/filtersSlice";
import languageSlice from "./slices/languageSlice";
import revisionsSlice from "./slices/revisionsSlice";
import usersSlice from "./slices/usersSlice";

import type { IIpcProvider } from "../types/types";

export const isDevMode = !!import.meta.env?.DEV;
const useReduxDevTools = import.meta.env?.VITE_REDUX_DEV_TOOLS === "true";

export const rootReducer = combineReducers({
  branchesSlice,
  filtersSlice,
  languageSlice,
  revisionsSlice,
  usersSlice,
});

export const createStoreWithIpcProvider = (
  ipcProvider: IIpcProvider,
  // Possibility to extend functionality by providing additional middleware from the hsot app
  platformMiddleware?: Middleware<Record<string, never>, RootState>[]
) =>
  configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        // Dev-only check that deep-walks the multi-thousand-revision state on every
        // dispatch, dominating dev frame time during the initial load.
        immutableCheck: false,
        thunk: {
          extraArgument: { ipcProvider },
        },
      })
        .concat([
          createDebugMiddleware(),
          createIPCMiddleware(instrumentIpcProvider(ipcProvider)),
          createAutoRevealMiddleware(),
          createArchiveVisibilityMiddleware(),
          createUserResolutionMiddleware(),
        ])
        .concat(platformMiddleware || []),
    enhancers: (getDefaultEnhancers) =>
      getDefaultEnhancers().concat(frameBatchedNotificationsEnhancer),
    devTools: useReduxDevTools
      ? {
          name: "branch-visualizer",
          maxAge: 1000,
        }
      : false,
  });

export type RevisionControlStore = ReturnType<
  typeof createStoreWithIpcProvider
>;
export type RootState = ReturnType<typeof rootReducer>;
export type AppDispatch = ReturnType<
  typeof createStoreWithIpcProvider
>["dispatch"];
