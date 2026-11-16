// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isAnyOf, type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";

import { filesTreeAddToIgnore } from "../actions/filesTreeAddToIgnore";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreRepositoryScan } from "../actions/loreRepositoryScan";
import {
  lastLoadedRepositoryIgnoredPathsSelector,
  lastLoadedRepositoryOutOfViewPathsSelector,
} from "../selectors/lastLoadedRepositorySelector";

import type { AppDispatch, RootState } from "../store";

// One-way bridge: pushes the loaded repo's SDK-reported ignore and
// view-excluded paths into the main-process watcher's exclude set. Fires on
// load (fresh), scan (user edited .loreignore + rescanned), and add-to-ignore
// (so the newly ignored path stops churning the watcher before the next scan).
export const watcherExcludeMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    const action = unknownAction as { type: string; payload: unknown };
    const result = next(action);

    if (
      isAnyOf(
        loreLoadRepository.fulfilled.match,
        loreRepositoryScan.fulfilled.match,
        filesTreeAddToIgnore.fulfilled.match
      )(action)
    ) {
      // Non-activating (import) loads don't switch the watcher, so skip the
      // push to avoid overwriting the open repo's excludes. Scans have no
      // activate arg, so this only gates the load case.
      if (loreLoadRepository.fulfilled.match(action)) {
        const fulfilled = action as ReturnType<
          typeof loreLoadRepository.fulfilled
        >;
        if (fulfilled.meta.arg.activate === false) {
          return result;
        }
      }

      const state = storeApi.getState();
      const ignoredPaths = lastLoadedRepositoryIgnoredPathsSelector(state);
      const outOfViewPaths = lastLoadedRepositoryOutOfViewPathsSelector(state);
      void window.api.setRepositoryExcludedPaths([
        ...ignoredPaths,
        ...outOfViewPaths,
      ]);
    }

    return result;
  };
};
