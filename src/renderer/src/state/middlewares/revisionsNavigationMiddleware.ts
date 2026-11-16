// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import {
  cancelReads,
  isSameRepositoryPath,
} from "@renderer/utils/loreReadCancellation";
import { matchRevisionsPath } from "@renderer/utils/urlHelpers";
import { LOCATION_CHANGE } from "redux-first-history";

import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";

import type { AppDispatch, RootState } from "../store";

// Leaving Revisions cancels its long-lived history reads; branch/repo switches
// cancel their own fetches in their thunks.
export const revisionsNavigationMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  // Cancel on the transition off the page, not on "not currently on it".
  // Otherwise every later navigation re-cancels, killing the background
  // refreshes that keep running while the user is elsewhere.
  let wasOnRevisions = false;

  return (next) => (unknownAction) => {
    const action = unknownAction as { type: string };
    const result = next(unknownAction);

    if (action.type !== LOCATION_CHANGE) return result;

    const state = storeApi.getState();
    const isOnRevisions = Boolean(
      matchRevisionsPath(state.router.location?.pathname ?? "")
    );
    const leftRevisions = wasOnRevisions && !isOnRevisions;
    wasOnRevisions = isOnRevisions;
    if (!leftRevisions) return result;

    // Closing the repository cancels unscoped from RepositoryRouteLayout, so a
    // navigation with no active repository is already covered — and cancelling
    // unscoped here would reach a read the next repository just registered.
    const repository = lastLoadedRepositorySelector(state);
    if (!repository) return result;

    // Only this page's surface is cancelled: post-commit refetches must survive,
    // and plugin reads set no surface so they are never collateral here.
    cancelReads(
      "revisionHistory",
      (read) =>
        read.surface === "revisionsPage" &&
        isSameRepositoryPath(read.repositoryPath, repository.repositoryPath)
    );

    return result;
  };
};
