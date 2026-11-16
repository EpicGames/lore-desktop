// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Cancels via the thunk's abort() (the old modal Cancel's path: auth, retries, backoff).
// Outside Redux: functions aren't serializable and rows are mirrored over IPC.

interface CancellableThunk extends PromiseLike<unknown> {
  requestId: string;
  abort: (reason?: string) => void;
}

const abortByRequestId: Record<string, () => void> = Object.create(null);

export function trackCloneCancellation(thunk: CancellableThunk): void {
  const { requestId } = thunk;
  abortByRequestId[requestId] = () => thunk.abort();
  // Never rejects: RTK resolves with the fulfilled/rejected action.
  void Promise.resolve(thunk).then(() => {
    delete abortByRequestId[requestId];
  });
}

export function cancelClone(requestId: string): void {
  abortByRequestId[requestId]?.();
}
