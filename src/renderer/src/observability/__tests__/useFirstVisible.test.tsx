// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, renderHook } from "@testing-library/react";

import { useFirstVisible } from "../useFirstVisible";

import type { OperationHandle } from "../operation";

let frames: (() => void)[];
let tasks: (() => void)[];
let cancelledFrames: number[];

class FakeMessageChannel {
  port1: { onmessage: (() => void) | null; close: () => void };
  port2: { postMessage: () => void; close: () => void };

  constructor() {
    let closed = false;
    const close = () => {
      closed = true;
    };
    this.port1 = { onmessage: null, close };
    this.port2 = {
      postMessage: () => {
        tasks.push(() => {
          if (!closed) this.port1.onmessage?.();
        });
      },
      close,
    };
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

function makeOperation(): OperationHandle {
  return { markFirstVisible: vi.fn() } as unknown as OperationHandle;
}

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  tasks = [];
  cancelledFrames = [];
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
    cancelledFrames.push(handle);
    frames = [];
  });
  vi.stubGlobal("MessageChannel", FakeMessageChannel);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useFirstVisible", () => {
  it("marks once, after a frame and then a task", () => {
    const operation = makeOperation();
    const { rerender } = renderHook(
      ({ ready }) => useFirstVisible(operation, ready),
      { initialProps: { ready: true } }
    );

    expect(operation.markFirstVisible).not.toHaveBeenCalled();
    runFrames();
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
    runTasks();
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);

    rerender({ ready: false });
    rerender({ ready: true });
    runFrames();
    runTasks();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
  });

  it("marks a new operation instance again", () => {
    const first = makeOperation();
    const second = makeOperation();
    const { rerender } = renderHook(
      ({ operation }) => useFirstVisible(operation, true),
      { initialProps: { operation: first } }
    );
    runFrames();
    runTasks();

    rerender({ operation: second });
    runFrames();
    runTasks();

    expect(first.markFirstVisible).toHaveBeenCalledTimes(1);
    expect(second.markFirstVisible).toHaveBeenCalledTimes(1);
  });

  it("falls back after 2000 ms with no frame, flagged", () => {
    const operation = makeOperation();
    renderHook(() => useFirstVisible(operation, true));

    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(operation.markFirstVisible).toHaveBeenCalledWith(true);

    runFrames();
    runTasks();
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
  });

  it("does not fall back once a frame has run", () => {
    const operation = makeOperation();
    renderHook(() => useFirstVisible(operation, true));

    runFrames();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    runTasks();

    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
  });

  it("does nothing while ready is false or the operation is missing", () => {
    const operation = makeOperation();
    renderHook(() => useFirstVisible(operation, false));
    renderHook(() => useFirstVisible(undefined, true));

    runFrames();
    runTasks();
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(frames).toHaveLength(0);
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
  });

  it("cancels the frame and the fallback on unmount", () => {
    const operation = makeOperation();
    const { unmount } = renderHook(() => useFirstVisible(operation, true));

    unmount();
    runFrames();
    runTasks();
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(cancelledFrames).toHaveLength(1);
    expect(operation.markFirstVisible).not.toHaveBeenCalled();
  });

  it("cancels a pending task on unmount after the frame", () => {
    const operation = makeOperation();
    const { unmount } = renderHook(() => useFirstVisible(operation, true));

    runFrames();
    unmount();
    runTasks();

    expect(operation.markFirstVisible).not.toHaveBeenCalled();
  });

  it("falls back to timers when rAF and MessageChannel are missing", () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);
    vi.stubGlobal("MessageChannel", undefined);
    const operation = makeOperation();
    renderHook(() => useFirstVisible(operation, true));

    // Fake timers schedule a zero-delay timer set during a tick at 1 ms.
    act(() => {
      vi.advanceTimersByTime(1);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(operation.markFirstVisible).toHaveBeenCalledWith(false);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(operation.markFirstVisible).toHaveBeenCalledTimes(1);
  });
});
