// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import i18nInstance from "@renderer/utils/i18n";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner, removeAlertBanner } from "../slices/alertBannersSlice";

import type { AppDispatch, RootState } from "../store";

export const REPOSITORY_METADATA_MISSING_ALERT_ID =
  "repository-metadata-missing";

export const isMetadataMissingAlertShowing = (state: RootState): boolean =>
  state.alertBanners.alerts.some(
    (alert) => alert.id === REPOSITORY_METADATA_MISSING_ALERT_ID
  );

// Without .lore/.urc main refuses every Lore call; only the console said so.
export const repositoryMetadataMissingAlertMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  const clear = () => {
    if (isMetadataMissingAlertShowing(storeApi.getState())) {
      storeApi.dispatch(
        removeAlertBanner(REPOSITORY_METADATA_MISSING_ALERT_ID)
      );
    }
  };

  window.api.onRepositoryMetadataMissing(() => {
    if (!lastLoadedRepositorySelector(storeApi.getState())) return;
    storeApi.dispatch(
      addAlertBanner({
        id: REPOSITORY_METADATA_MISSING_ALERT_ID,
        status: "critical",
        message: i18nInstance.t("repositoryMetadata.banner.missing"),
      })
    );
  });

  // META_CHANGE is only sent while a marker exists.
  window.api.onRepositoryMetaChange(clear);

  return (next) => (action) => {
    const result = next(action);
    // An activating load proves the repo is readable, or switched repos.
    if (
      loreLoadRepository.fulfilled.match(action) &&
      (action as ReturnType<typeof loreLoadRepository.fulfilled>).meta.arg
        .activate !== false
    ) {
      clear();
    }
    return result;
  };
};
