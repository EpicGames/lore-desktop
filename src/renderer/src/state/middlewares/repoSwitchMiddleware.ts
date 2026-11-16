// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import { clearAllAlerts } from "../slices/alertBannersSlice";
import { clearAllProcesses } from "../slices/backgroundProcessesSlice";
import { resetConfirmationDialogState } from "../slices/confirmationDialogSlice";
import { resetFilesTree } from "../slices/filesTreeSlice";

import type { AppDispatch, RootState } from "../store";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

export const repoSwitchMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) =>
  (next) =>
  (unknownAction) => {
    const fulfilledAction = loreLoadRepository.fulfilled.match(unknownAction)
      ? (unknownAction as ReturnType<typeof loreLoadRepository.fulfilled>)
      : null;

    // Skip the reset for non-activating loads (import) so the open repo's
    // processes/alerts/file tree survive.
    const isActivatingLoad =
      fulfilledAction && fulfilledAction.meta.arg.activate !== false;

    const prevRepoHash = isActivatingLoad
      ? storeApi.getState().repositories.lastLoadedRepositoryHash
      : null;

    next(unknownAction);

    if (
      isActivatingLoad &&
      prevRepoHash &&
      prevRepoHash !==
        hashRepositoryPath(fulfilledAction.payload.repositoryPath)
    ) {
      storeApi.dispatch(clearAllProcesses());
      storeApi.dispatch(resetConfirmationDialogState());
      storeApi.dispatch(clearAllAlerts());
      storeApi.dispatch(resetFilesTree());
    }
  };
