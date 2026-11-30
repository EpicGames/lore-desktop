// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  WORKER_BATCH_INTERVAL_MS,
  WORKER_MAX_BATCH,
  createWorkerEventBatcher,
} from "../workerEventBatcher";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const event = (tag: number) => ({ tag }) as unknown as LoreEvent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createWorkerEventBatcher", () => {
  it("ships a full batch at once and the remainder on the timer", () => {
    const ship = vi.fn();
    const batcher = createWorkerEventBatcher(ship);

    for (let i = 0; i < WORKER_MAX_BATCH + 2; i++) batcher.push(event(i));
    expect(ship).toHaveBeenCalledTimes(1);
    expect(ship.mock.calls[0][0]).toHaveLength(WORKER_MAX_BATCH);

    vi.advanceTimersByTime(WORKER_BATCH_INTERVAL_MS);
    expect(ship).toHaveBeenCalledTimes(2);
    expect(ship.mock.calls[1][0].map((e: { tag: number }) => e.tag)).toEqual([
      WORKER_MAX_BATCH,
      WORKER_MAX_BATCH + 1,
    ]);
  });

  it("ships what is pending on flush and nothing twice", () => {
    const ship = vi.fn();
    const batcher = createWorkerEventBatcher(ship);

    batcher.push(event(1));
    batcher.flush();
    batcher.flush();
    vi.advanceTimersByTime(WORKER_BATCH_INTERVAL_MS);

    expect(ship).toHaveBeenCalledTimes(1);
    expect(ship.mock.calls[0][0]).toEqual([event(1)]);
  });
});
