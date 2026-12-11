// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Link } from "@epicgames/eds-react";
import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import i18nInstance from "@renderer/utils/i18n";
import React from "react";

import {
  branchListRefreshRule,
  dispatchBranchListRefresh,
} from "./branchListRefreshRules";
import { isSignedOutAlertShowing } from "./signedOutAlertMiddleware";
import { loreBranchList } from "../actions/loreBranchList";
import { isRemoteBranchListingEnabledSelector } from "../selectors/branchFilterSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner, removeAlertBanner } from "../slices/alertBannersSlice";

import type { AppDispatch, RootState } from "../store";
import type { LinkProps } from "@epicgames/eds-react";
import type { ReactElement } from "react";

export const REMOTE_BRANCHES_FAILED_ALERT_ID = "remote-branches-refresh-failed";

const isShowing = (state: RootState): boolean =>
  state.alertBanners.alerts.some(
    (alert) => alert.id === REMOTE_BRANCHES_FAILED_ALERT_ID
  );

export const remoteBranchesAlertMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  // Closure state: the user closing the banner is only visible as a remove we
  // didn't issue; it stays closed for that repository until a listing succeeds.
  let dismissedPath: string | undefined;
  let bannerPath: string | undefined;
  let removingOwnBanner = false;

  const removeBanner = () => {
    removingOwnBanner = true;
    try {
      storeApi.dispatch(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));
    } finally {
      removingOwnBanner = false;
    }
  };

  return (next) => (action) => {
    const result = next(action);

    if (
      removeAlertBanner.match(action) &&
      action.payload === REMOTE_BRANCHES_FAILED_ALERT_ID
    ) {
      if (!removingOwnBanner) dismissedPath = bannerPath;
      return result;
    }

    const state = storeApi.getState();

    if (
      loreBranchList.fulfilled.match(action) &&
      action.meta.arg.location === "remote"
    ) {
      // A cache hit or joined run also fulfils; only a cleared error proves the server answered.
      const remote =
        state.branches.list[action.meta.arg.repositoryId]?.listStatus?.remote;
      if (remote && remote.error === null) {
        if (dismissedPath === action.meta.arg.path) dismissedPath = undefined;
        if (isShowing(state) && action.meta.arg.path === bannerPath) {
          removeBanner();
        }
      }
      return result;
    }

    if (
      loreBranchList.rejected.match(action) &&
      action.meta.arg.location === "remote" &&
      action.error.name !== "AbortError"
    ) {
      const repository = lastLoadedRepositorySelector(state);
      const path = repository?.repositoryPath;
      if (
        !repository ||
        !path ||
        action.meta.arg.path !== path ||
        !isRemoteBranchListingEnabledSelector(state) ||
        dismissedPath === path ||
        isSignedOutAlertShowing(state)
      ) {
        return result;
      }
      bannerPath = path;
      storeApi.dispatch(
        addAlertBanner({
          id: REMOTE_BRANCHES_FAILED_ALERT_ID,
          status: "warning",
          message: i18nInstance.t("branches.remoteStale"),
          link: React.createElement(
            Link,
            {
              onClick: (e: React.MouseEvent) => {
                e.preventDefault();
                removeBanner();
                dispatchBranchListRefresh(
                  storeApi.dispatch,
                  { id: repository.id, repositoryPath: path },
                  branchListRefreshRule("manual"),
                  { userRequested: true }
                );
              },
            },
            i18nInstance.t("branches.retry")
          ) as ReactElement<LinkProps>,
        })
      );
      return result;
    }

    // Turning Remote off re-arms the banner for the next time it is turned on.
    if (dismissedPath && !isRemoteBranchListingEnabledSelector(state)) {
      dismissedPath = undefined;
    }
    // Covers Remote turned off, another repository loaded, and the signed-out
    // banner arriving after ours (it already explains the failure).
    if (isShowing(state)) {
      const loadedPath = lastLoadedRepositorySelector(state)?.repositoryPath;
      if (
        !isRemoteBranchListingEnabledSelector(state) ||
        loadedPath !== bannerPath ||
        isSignedOutAlertShowing(state)
      ) {
        removeBanner();
      }
    }

    return result;
  };
};
