// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createLoreEventBatcher } from "./loreEventBatcher";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

function makeEvent(n: number): LoreEvent {
  return { tag: "entry", data: { n } } as unknown as LoreEvent;
}

describe("createLoreEventBatcher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces events pushed within the window into one batch", () => {
    const ship = vi.fn();
    const batcher = createLoreEventBatcher(ship, { intervalMs: 50 });

    batcher.push(makeEvent(1));
    batcher.push(makeEvent(2));
    batcher.push(makeEvent(3));

    expect(ship).not.toHaveBeenCalled();

    vi.advanceTimersByTime(50);

    expect(ship).toHaveBeenCalledTimes(1);
    expect(ship).toHaveBeenCalledWith([
      makeEvent(1),
      makeEvent(2),
      makeEvent(3),
    ]);
  });

  it("starts a fresh window after a flush rather than shipping stale events twice", () => {
    const ship = vi.fn();
    const batcher = createLoreEventBatcher(ship, { intervalMs: 50 });

    batcher.push(makeEvent(1));
    vi.advanceTimersByTime(50);
    batcher.push(makeEvent(2));
    vi.advanceTimersByTime(50);

    expect(ship).toHaveBeenNthCalledWith(1, [makeEvent(1)]);
    expect(ship).toHaveBeenNthCalledWith(2, [makeEvent(2)]);
  });

  // A stream that drains entirely in microtasks never yields to the timer, so
  // the size cap is the only thing bounding batch size there.
  it("ships immediately at maxBatch without waiting for the timer", () => {
    const ship = vi.fn();
    const batcher = createLoreEventBatcher(ship, {
      intervalMs: 50,
      maxBatch: 3,
    });

    batcher.push(makeEvent(1));
    batcher.push(makeEvent(2));
    batcher.push(makeEvent(3));

    expect(ship).toHaveBeenCalledTimes(1);
    expect(ship).toHaveBeenCalledWith([
      makeEvent(1),
      makeEvent(2),
      makeEvent(3),
    ]);

    batcher.push(makeEvent(4));
    batcher.flush();

    expect(ship).toHaveBeenNthCalledWith(2, [makeEvent(4)]);
  });

  it("flush cancels the pending timer so the batch ships exactly once", () => {
    const ship = vi.fn();
    const batcher = createLoreEventBatcher(ship, { intervalMs: 50 });

    batcher.push(makeEvent(1));
    batcher.flush();
    vi.advanceTimersByTime(500);

    expect(ship).toHaveBeenCalledTimes(1);
  });

  it("flush with nothing pending ships nothing", () => {
    const ship = vi.fn();
    createLoreEventBatcher(ship).flush();

    expect(ship).not.toHaveBeenCalled();
  });
});
