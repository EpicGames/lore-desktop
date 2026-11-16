// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import { isUefnUnsupportedError } from "@shared/loreErrors";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import { openUefnDialog } from "../slices/uefnDialogSlice";

import type { AppDispatch, RootState } from "../store";

type LoreLoadRepositoryRejected = ReturnType<
  typeof loreLoadRepository.rejected
>;

// Every repo-loading surface (import, add-existing, open-from-list) funnels
// through loreLoadRepository, which rejects with the SDK's Oodle message for a
// UEFN repo. Mapping UEFN -> dialog here (vs. in each caller) is the single
// source of truth; callers keep their generic error handling untouched.
export const uefnDialogMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    const result = next(unknownAction);

    const rejectedAction = loreLoadRepository.rejected.match(unknownAction)
      ? (unknownAction as LoreLoadRepositoryRejected)
      : null;

    if (
      rejectedAction &&
      !rejectedAction.meta.rejectedWithValue &&
      isUefnUnsupportedError(rejectedAction.error?.message)
    ) {
      storeApi.dispatch(openUefnDialog());
    }

    return result;
  };
};
