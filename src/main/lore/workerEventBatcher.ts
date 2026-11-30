// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// One process message per batch, not per event: a 9,112-branch list was 9,112
// structured clones from the worker to main. Same bounds as main's batcher to
// the renderer (loreEventBatcher.ts), which is not reused here because it loads
// electron-log into the worker process.
export const WORKER_BATCH_INTERVAL_MS = 50;
export const WORKER_MAX_BATCH = 500;

export interface WorkerEventBatcher {
  push(event: LoreEvent): void;
  // Must run before the command's result message: the manager settles the
  // command on it and drops events that arrive later.
  flush(): void;
}

export function createWorkerEventBatcher(
  ship: (events: LoreEvent[]) => void
): WorkerEventBatcher {
  let pending: LoreEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending.length === 0) return;
    const batch = pending;
    pending = [];
    ship(batch);
  };

  return {
    push(event) {
      pending.push(event);
      if (pending.length >= WORKER_MAX_BATCH) flush();
      else timer ??= setTimeout(flush, WORKER_BATCH_INTERVAL_MS);
    },
    flush,
  };
}
