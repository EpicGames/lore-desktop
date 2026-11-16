// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Coalesces one command's streamed events so each flush is a single
// webContents.send (one structured clone, one renderer wake-up) instead of one
// per event.
//
// Macrotask timer, not queueMicrotask: this sits directly on a `for await` that
// resumes on the microtask queue, so a microtask flush would batch nothing.
// (portBatcher.ts can coalesce on a microtask because eventDispatcher.ts's 16 ms
// batcher already hands it same-tick bursts.) A stream that drains entirely in
// microtasks never lets the timer fire, so maxBatch bounds size there.

import log from "electron-log";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

export interface LoreEventBatcher {
  push(event: LoreEvent): void;
  // Callers must flush before the command's terminal signal: the renderer drops
  // its per-command buffers on LORE_INVOKE_END.
  flush(): void;
}

const BATCH_INTERVAL_MS = 50;
const MAX_BATCH = 500;

export function createLoreEventBatcher(
  ship: (events: LoreEvent[]) => void,
  options: { intervalMs?: number; maxBatch?: number } = {}
): LoreEventBatcher {
  const intervalMs = options.intervalMs ?? BATCH_INTERVAL_MS;
  const maxBatch = options.maxBatch ?? MAX_BATCH;

  let pending: LoreEvent[] = [];
  let timer: NodeJS.Timeout | null = null;

  function flush(): void {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending.length === 0) return;
    const batch = pending;
    pending = [];
    // Timer-driven flushes run outside the caller's try/catch, so a throwing
    // ship would surface as an unhandled main-process exception. Matches
    // eventDispatcher.ts's flush.
    try {
      ship(batch);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      log.error(`Lore event batch flush threw: ${err.message}`);
    }
  }

  return {
    push(event) {
      pending.push(event);
      if (pending.length >= maxBatch) {
        flush();
        return;
      }
      timer ??= setTimeout(flush, intervalMs);
    },
    flush,
  };
}
