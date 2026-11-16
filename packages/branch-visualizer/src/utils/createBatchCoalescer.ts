// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface IBatchCoalescer<T> {
  push: (entries: T[]) => void;
  flush: () => void;
  reset: () => void;
}

export const createBatchCoalescer = <T>(
  onFlush: (entries: T[]) => void,
  intervalMs: number
): IBatchCoalescer<T> => {
  let buffer: T[] = [];
  let lastFlushAt = Number.NEGATIVE_INFINITY;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const cancelTimer = () => {
    if (timeoutId === null) return;
    clearTimeout(timeoutId);
    timeoutId = null;
  };

  const flush = () => {
    cancelTimer();
    if (buffer.length === 0) return;
    const entries = buffer;
    buffer = [];
    lastFlushAt = Date.now();
    onFlush(entries);
  };

  const push = (entries: T[]) => {
    for (const entry of entries) {
      buffer.push(entry);
    }
    const sinceLastFlush = Date.now() - lastFlushAt;
    if (sinceLastFlush >= intervalMs) {
      flush();
      return;
    }
    if (timeoutId === null) {
      timeoutId = setTimeout(flush, intervalMs - sinceLastFlush);
    }
  };

  const reset = () => {
    cancelTimer();
    buffer = [];
    lastFlushAt = Number.NEGATIVE_INFINITY;
  };

  return { push, flush, reset };
};
