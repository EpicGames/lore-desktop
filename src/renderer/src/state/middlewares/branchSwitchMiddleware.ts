// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  buildFileBrowserUrl,
  matchFileBrowserPath,
  safeDecode,
} from "@renderer/utils/urlHelpers";
import { push } from "redux-first-history";

import { loreBranchSwitch } from "../actions/loreBranchSwitch";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { type AppDispatch, type RootState } from "../store";

import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

// Updates the file browser URL to reflect the new branch after a switch.
// The file browser embeds the branch name in its URL — all other pages do not,
// so they need no URL adjustment.
export const branchSwitchMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    next(unknownAction);

    if (loreBranchSwitch.fulfilled.match(unknownAction)) {
      const state = storeApi.getState();
      const location = state.router.location;
      const repository = lastLoadedRepositorySelector(state);

      if (!repository || !location) return;

      const fileBrowserMatch = matchFileBrowserPath(location.pathname);
      if (fileBrowserMatch) {
        const branchName = unknownAction.meta.arg.branch;
        const filePath = safeDecode(fileBrowserMatch.params["*"]) ?? "";
        storeApi.dispatch(
          push(buildFileBrowserUrl(repository.id, branchName, filePath))
        );
      }
    }
  };
};
