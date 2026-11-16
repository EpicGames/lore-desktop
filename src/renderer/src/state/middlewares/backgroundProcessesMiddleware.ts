// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  type Middleware,
  type MiddlewareAPI,
  type Action,
} from "@reduxjs/toolkit";
import { initialSyncProgress } from "@renderer/utils/syncProgress";
import { isUefnUnsupportedError } from "@shared/loreErrors";

import { addAlertBanner } from "../slices/alertBannersSlice";
import {
  addBackgroundProcess,
  ProcessStatus,
  removeBackgroundProcess,
} from "../slices/backgroundProcessesSlice";

import type { AppDispatch, RootState } from "../store";

const ERROR_DISPLAY_DURATION = 5000;

// The only thunks a deliberate cancel (Stop button, navigation, branch/repo
// switch) ever aborts — all reads, mirroring isCancellable's routing. Writes
// are structurally uncancellable: an AbortError on one would mean the client
// gave up while the SDK kept running the write, so it must surface as FAILED,
// not be silently reported as cancelled.
const CANCELLED_AS_SUPERSEDED_TYPES = new Set([
  "lore/repositoryClone",
  "lore/repositoryScan",
  "lore/branchList",
  "lore/revisionHistory",
  // Superseded by a newer load of another repository (latestRequestId guard)
  // - deliberate supersession, not a failure.
  "lore/loadRepository",
]);

// Thunks that stream a phase and percentage into their own row (see
// createSyncProgressReporter). Seeded at /pending so the bar is labelled from
// the first frame, and so the slice knows the row can't be shared.
const PROGRESS_REPORTING_TYPES = new Set([
  "lore/branchSwitch",
  "lore/revisionSync",
]);

const messageKeyMap: Record<string, string> = {
  "lore/branchArchive": "branches.toast.archiving",
  "lore/branchMerge": "branches.toast.merging",
  "lore/branchMergeAbort": "branches.toast.abortingMerge",
  "lore/branchPush": "branches.toast.pushing",
  "lore/branchRestore": "branches.toast.restoring",
  "lore/branchSwitch": "branches.toast.switching",
  "lore/branchList": "branches.toast.fetching",
  "lore/fileStage": "filesTree.toast.staging",
  "lore/fileUnstage": "filesTree.toast.unstaging",
  "lore/fileReset": "filesTree.toast.reset",
  "lore/revisionCommit": "revisions.toast.committing",
  "lore/revisionSync": "revisions.toast.syncing",
  "lore/revisionHistory": "revisions.toast.loading",
  "lore/repositoryClone": "clone.toast.cloning",
  "lore/repositoryCreate": "createRepository.toast.creating",
  "lore/repositoryCreateAndLoad": "createRepository.toast.creating",
  "lore/loadRepository": "repositories.toast.importing",
  "lore/repositoryScan": "filesTree.toast.scanning",
};

// Labels that name their subject when the dispatch says what it is, so
// concurrent rows of one operation (several clones) can be told apart.
const getMessage = (
  baseType: string,
  arg: Record<string, unknown> | undefined
): { messageKey?: string; messageParams?: Record<string, string> } => {
  if (
    baseType === "lore/repositoryClone" &&
    typeof arg?.repositoryName === "string"
  ) {
    return {
      messageKey: "clone.toast.cloningRepository",
      messageParams: { repositoryName: arg.repositoryName },
    };
  }
  return { messageKey: messageKeyMap[baseType] };
};

type AsyncThunkActionMeta = {
  arg?: Record<string, unknown>;
  requestId: string;
};

interface AsyncThunkAction extends Action<string> {
  payload?: unknown;
  meta: AsyncThunkActionMeta;
  error?: {
    name?: string;
    message?: string;
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isAsyncThunkAction = (action: any): action is AsyncThunkAction => {
  return (
    typeof action.type === "string" &&
    action.meta &&
    typeof action.meta.requestId === "string"
  );
};

export const backgroundProcessesMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => async (unknownAction) => {
    if (!isAsyncThunkAction(unknownAction)) {
      return next(unknownAction);
    }
    const action = unknownAction as AsyncThunkAction;
    if (!action.type.startsWith("lore/")) {
      return next(action);
    }
    const showProgress = action.meta.arg?.showProgress;
    if (!showProgress) {
      return next(action);
    }

    const baseType = action.type.replace(/\/(pending|fulfilled|rejected)$/, "");
    const message = getMessage(baseType, action.meta.arg);

    if (action.type.endsWith("/pending")) {
      storeApi.dispatch(
        addBackgroundProcess({
          id: action.meta.requestId,
          baseType,
          status: ProcessStatus.RUNNING,
          ...message,
          // Spread, not shared: immer freezes whatever lands in state.
          ...(PROGRESS_REPORTING_TYPES.has(baseType)
            ? { progress: { ...initialSyncProgress } }
            : {}),
        })
      );
    }

    if (action.type.endsWith("/fulfilled")) {
      storeApi.dispatch(removeBackgroundProcess({ id: action.meta.requestId }));
    }
    if (action.type.endsWith("/rejected")) {
      const errorMessage = action.error?.message ?? "";
      // A cancelled READ is supersession, not failure: no FAILED state, no
      // warning banner. Scoped to the cancellable read thunks so an aborted
      // write can never masquerade as a benign cancellation.
      const isCancelledAbort =
        action.error?.name === "AbortError" &&
        CANCELLED_AS_SUPERSEDED_TYPES.has(baseType);
      // UEFN errors get their own dialog (via uefnDialogMiddleware); skip the
      // FAILED progress indicator and warning banner for them.
      const isUefn = isUefnUnsupportedError(errorMessage);
      storeApi.dispatch(removeBackgroundProcess({ id: action.meta.requestId }));
      if (!isCancelledAbort && !isUefn) {
        storeApi.dispatch(
          addBackgroundProcess({
            id: action.meta.requestId,
            baseType,
            status: ProcessStatus.FAILED,
            ...message,
            errorMessage,
          })
        );
        setTimeout(() => {
          storeApi.dispatch(
            removeBackgroundProcess({ id: action.meta.requestId })
          );
          storeApi.dispatch(
            addAlertBanner({
              // Keyed by operation + message rather than requestId: concurrent
              // duplicate dispatches (two components fetching the branch list
              // on mount) fail together with the same error, and per-request
              // ids would stack identical banners. The slice dedupes by id.
              id: `${baseType}:${errorMessage}`,
              status: "warning",
              message: errorMessage,
            })
          );
        }, ERROR_DISPLAY_DURATION);
      }
    }

    return next(action);
  };
};
