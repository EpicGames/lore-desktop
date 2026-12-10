// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterPaint, markAfterPaint } from "../markAfterPaint";

import type { OperationHandle } from "../operation";

let frames: (() => void)[];
let tasks: (() => void)[];
let channels: FakeMessageChannel[];

class FakeMessageChannel {
  port1 = {
    onmessage: null as (() => void) | null,
    close: vi.fn(),
  };
  port2 = {
    postMessage: () => {
      // A closed port drops undelivered messages.
      tasks.push(() => {
        if (!this.port1.close.mock.calls.length) this.port1.onmessage?.();
      });
    },
    close: vi.fn(),
  };

  constructor() {
    channels.push(this);
  }
}

function runFrames() {
  const pending = frames;
  frames = [];
  for (const frame of pending) frame();
}

function runTasks() {
  const pending = tasks;
  tasks = [];
  for (const task of pending) task();
}

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  tasks = [];
  channels = [];
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  vi.stubGlobal("MessageChannel", FakeMessageChannel);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("afterPaint", () => {
  it("runs after a frame and then a task, closing both ports", () => {
    const cb = vi.fn();
    afterPaint(cb);

    runFrames();
    expect(cb).not.toHaveBeenCalled();
    runTasks();

    expect(cb).toHaveBeenCalledTimes(1);
    const [channel] = channels;
    expect(channel.port1.close).toHaveBeenCalled();
    expect(channel.port2.close).toHaveBeenCalled();
  });

  it("closes both ports when cancelled before the task", () => {
    const cb = vi.fn();
    const cancel = afterPaint(cb);

    runFrames();
    cancel();
    runTasks();

    expect(cb).not.toHaveBeenCalled();
    const [channel] = channels;
    expect(channel.port1.close).toHaveBeenCalled();
    expect(channel.port2.close).toHaveBeenCalled();
  });

  it("never runs when cancelled before the frame", () => {
    const cb = vi.fn();
    const onFallback = vi.fn();
    const cancel = afterPaint(cb, { onFallback });

    cancel();
    runFrames();
    runTasks();
    vi.advanceTimersByTime(5000);

    expect(cb).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
    expect(channels).toHaveLength(0);
  });

  it("calls onFallback when no frame runs within fallbackMs", () => {
    const cb = vi.fn();
    const onFallback = vi.fn();
    afterPaint(cb, { fallbackMs: 500, onFallback });

    vi.advanceTimersByTime(499);
    expect(onFallback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(onFallback).toHaveBeenCalledTimes(1);
    runFrames();
    runTasks();
    expect(cb).not.toHaveBeenCalled();
  });

  it("calls cb on fallback when no onFallback is given", () => {
    const cb = vi.fn();
    afterPaint(cb);

    vi.advanceTimersByTime(2000);

    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("does not fall back once a frame has run", () => {
    const cb = vi.fn();
    const onFallback = vi.fn();
    afterPaint(cb, { onFallback });

    runFrames();
    vi.advanceTimersByTime(5000);
    runTasks();

    expect(onFallback).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("falls back to timers when rAF and MessageChannel are missing", () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);
    vi.stubGlobal("MessageChannel", undefined);
    const cb = vi.fn();
    afterPaint(cb);

    // Fake timers schedule a zero-delay timer set during a tick at 1 ms.
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(1);

    expect(cb).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe("markAfterPaint", () => {
  function makeOperation(done = false): OperationHandle {
    return {
      markFirstVisible: vi.fn(),
      isDone: () => done,
    } as unknown as OperationHandle;
  }

  it("marks after paint, unflagged", () => {
    const operation = makeOperation();
    markAfterPaint(operation);

    runFrames();
    runTasks();

    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });

  it("marks flagged on fallback", () => {
    const operation = makeOperation();
    markAfterPaint(operation);

    vi.advanceTimersByTime(2000);

    expect(operation.markFirstVisible).toHaveBeenCalledWith(true);
  });

  it("returns a cancel that stops the mark", () => {
    const operation = makeOperation();
    const cancel = markAfterPaint(operation);

    cancel();
    runFrames();
    runTasks();
    vi.advanceTimersByTime(5000);

    expect(operation.markFirstVisible).not.toHaveBeenCalled();
  });

  it("schedules nothing for a missing or finished operation", () => {
    markAfterPaint(undefined);
    markAfterPaint(makeOperation(true));

    expect(frames).toHaveLength(0);
  });
});
