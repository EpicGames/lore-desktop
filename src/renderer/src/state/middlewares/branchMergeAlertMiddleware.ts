// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import i18nInstance from "@renderer/utils/i18n";

import { loreBranchMerge } from "../actions/loreBranchMerge";
import { addAlertBanner, removeAlertBanner } from "../slices/alertBannersSlice";

import type { AppDispatch, RootState } from "../store";

const MERGE_SUCCESS_ALERT_ID = "branch-merge-success";
const MERGE_SUCCESS_DISMISS_MS = 5000;

let lastMergeAlertId: string | undefined;

export const branchMergeAlertMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    next(unknownAction);

    if (loreBranchMerge.fulfilled.match(unknownAction)) {
      // Conflicts route through conflictAlertMiddleware; only clean merges here.
      const { expectedConflictsCount } = storeApi.getState().branches;
      if ((expectedConflictsCount ?? 0) > 0) return;

      // Unique id per merge so a back-to-back merge remounts the banner with a
      // fresh dismiss timer; drop the previous one so they don't stack.
      if (lastMergeAlertId) {
        storeApi.dispatch(removeAlertBanner(lastMergeAlertId));
      }
      lastMergeAlertId = `${MERGE_SUCCESS_ALERT_ID}-${unknownAction.meta.requestId}`;
      storeApi.dispatch(
        addAlertBanner({
          id: lastMergeAlertId,
          status: "informational",
          message: i18nInstance.t("branches.banner.merged"),
          autoDismissMs: MERGE_SUCCESS_DISMISS_MS,
        })
      );
    }
  };
};
