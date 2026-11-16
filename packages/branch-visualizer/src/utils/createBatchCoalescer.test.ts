// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBatchCoalescer } from "./createBatchCoalescer";

const INTERVAL_MS = 250;

describe("createBatchCoalescer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("flushes the first push immediately", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);

    coalescer.push(["a"]);

    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith(["a"]);
  });

  it("merges pushes inside the interval into one trailing flush, in arrival order", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);

    vi.advanceTimersByTime(50);
    coalescer.push(["b", "c"]);
    vi.advanceTimersByTime(50);
    coalescer.push(["d"]);
    expect(onFlush).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(INTERVAL_MS);
    expect(onFlush).toHaveBeenCalledTimes(2);
    expect(onFlush).toHaveBeenLastCalledWith(["b", "c", "d"]);
  });

  it("times the trailing flush from the last flush, not from the first buffered push", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);

    vi.advanceTimersByTime(200);
    coalescer.push(["b"]);

    vi.advanceTimersByTime(49);
    expect(onFlush).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  it("flushes on arrival once the interval has passed even if the timer never fired", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);
    coalescer.push(["b"]);

    vi.setSystemTime(Date.now() + 5_000);
    coalescer.push(["c"]);

    expect(onFlush).toHaveBeenCalledTimes(2);
    expect(onFlush).toHaveBeenLastCalledWith(["b", "c"]);
  });

  it("does not flush twice when the starved timer finally fires", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);
    coalescer.push(["b"]);
    vi.setSystemTime(Date.now() + 5_000);
    coalescer.push(["c"]);

    vi.advanceTimersByTime(10_000);

    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  it("flushes at most once per interval after the leading flush", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<number>(onFlush, INTERVAL_MS);

    for (let i = 0; i < 100; i += 1) {
      coalescer.push([i]);
      vi.advanceTimersByTime(10);
    }
    vi.advanceTimersByTime(INTERVAL_MS);

    expect(onFlush.mock.calls.length).toBeLessThanOrEqual(5);
    expect(onFlush.mock.calls.flat(2)).toEqual(
      Array.from({ length: 100 }, (_, i) => i)
    );
  });

  it("flush delivers the buffer synchronously and cancels the trailing timer", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);
    coalescer.push(["b"]);

    coalescer.flush();
    expect(onFlush).toHaveBeenCalledTimes(2);
    expect(onFlush).toHaveBeenLastCalledWith(["b"]);

    vi.advanceTimersByTime(10_000);
    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  it("flush with nothing buffered does not call onFlush", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);

    coalescer.flush();

    expect(onFlush).not.toHaveBeenCalled();
  });

  it("reset drops the buffer, cancels the timer and re-arms the leading flush", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<string>(onFlush, INTERVAL_MS);
    coalescer.push(["a"]);
    coalescer.push(["b"]);

    coalescer.reset();
    vi.advanceTimersByTime(10_000);
    expect(onFlush).toHaveBeenCalledTimes(1);

    coalescer.push(["c"]);
    expect(onFlush).toHaveBeenCalledTimes(2);
    expect(onFlush).toHaveBeenLastCalledWith(["c"]);
  });

  it("buffers large pushes without exhausting the call stack", () => {
    const onFlush = vi.fn();
    const coalescer = createBatchCoalescer<number>(onFlush, INTERVAL_MS);
    coalescer.push([0]);
    const large = Array.from({ length: 200_000 }, (_, i) => i);

    coalescer.push(large);
    vi.advanceTimersByTime(INTERVAL_MS);

    expect(onFlush).toHaveBeenLastCalledWith(large);
  });
});
