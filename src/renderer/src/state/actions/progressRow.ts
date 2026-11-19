// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  createCountReporter,
  createProgressReporter,
  PROGRESS_REPORT_INTERVAL_MS,
} from "@renderer/utils/syncProgress";

import {
  addBackgroundProcessCount,
  setBackgroundProcessProgress,
  setBackgroundProcessRequestCount,
} from "../slices/backgroundProcessesSlice";

import type { Dispatch } from "@reduxjs/toolkit";
import type {
  ProgressCountKind,
  ProgressFold,
} from "@renderer/utils/syncProgress";

export interface ProgressRowRequest {
  showProgress?: boolean;
  // Toast row that appears only if the operation runs long.
  showDeferredProgress?: boolean;
  // Report into another operation's row (an inner step of it).
  progressRowId?: string;
}

// Undefined when no toast row exists for this request, so nothing is tracked.
export function progressRowIdFor(
  request: ProgressRowRequest,
  requestId: string
): string | undefined {
  if (request.progressRowId) return request.progressRowId;
  return request.showProgress || request.showDeferredProgress
    ? requestId
    : undefined;
}

export function createRowProgressReporter(
  dispatch: Dispatch,
  rowId: string | undefined,
  fold: ProgressFold
) {
  if (!rowId) return undefined;
  return createProgressReporter(
    fold,
    (progress) =>
      dispatch(setBackgroundProcessProgress({ id: rowId, progress })),
    PROGRESS_REPORT_INTERVAL_MS
  );
}

function createRowCountReporter(
  dispatch: Dispatch,
  rowId: string | undefined,
  countKind: ProgressCountKind
) {
  if (!rowId) return undefined;
  return createCountReporter((delta) =>
    dispatch(addBackgroundProcessCount({ id: rowId, delta, countKind }))
  );
}

// This request's own running count, at most once per window. Rows show the
// highest count among their requests (setBackgroundProcessRequestCount).
export function createRowRequestCountReporter(
  dispatch: Dispatch,
  requestId: string | undefined,
  countKind: ProgressCountKind,
  minIntervalMs = PROGRESS_REPORT_INTERVAL_MS
) {
  if (!requestId) return undefined;
  let latest = 0;
  let reported = 0;
  let reportedAt = -Infinity;
  const flush = () => {
    if (latest === reported) return;
    reported = latest;
    dispatch(
      setBackgroundProcessRequestCount({
        id: requestId,
        count: latest,
        countKind,
      })
    );
  };
  return {
    update: (count: number) => {
      latest = count;
      const now = Date.now();
      if (now - reportedAt < minIntervalMs) return;
      reportedAt = now;
      flush();
    },
    flush,
  };
}

// Lore reports a cumulative count; rows sum deltas across requests.
export function createCumulativeCountReporter(
  dispatch: Dispatch,
  rowId: string | undefined,
  countKind: ProgressCountKind
) {
  const counter = createRowCountReporter(dispatch, rowId, countKind);
  if (!counter) return undefined;
  let seen = 0;
  return {
    update: (cumulative: number) => {
      if (cumulative <= seen) return;
      counter.add(cumulative - seen);
      seen = cumulative;
    },
    flush: counter.flush,
  };
}
