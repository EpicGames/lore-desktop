// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { OperationHandle } from "./operation";

type Cancel = () => void;

interface AfterPaintOptions {
  // rAF never fires while the window is hidden; run anyway so the caller is
  // not left waiting forever.
  fallbackMs?: number;
  onFallback?: () => void;
}

// rAF and MessageChannel are absent in the node test environment.
function onNextFrame(cb: () => void): Cancel {
  if (typeof requestAnimationFrame === "function") {
    const handle = requestAnimationFrame(cb);
    return () => {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(handle);
      }
    };
  }
  const timer = setTimeout(cb, 0);
  return () => clearTimeout(timer);
}

// A task after the frame callback runs once the browser has painted that
// frame; rAF alone fires before paint.
function onNextTask(cb: () => void): Cancel {
  if (typeof MessageChannel === "function") {
    const channel = new MessageChannel();
    // An open port keeps the channel alive, so both are closed either way.
    const close = (): void => {
      channel.port1.close();
      channel.port2.close();
    };
    channel.port1.onmessage = () => {
      close();
      cb();
    };
    channel.port2.postMessage(null);
    return close;
  }
  const timer = setTimeout(cb, 0);
  return () => clearTimeout(timer);
}

export function afterPaint(
  cb: () => void,
  { fallbackMs = 2000, onFallback }: AfterPaintOptions = {}
): Cancel {
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelTask: Cancel | undefined;
  let frameRan = false;
  const cancelFrame = onNextFrame(() => {
    frameRan = true;
    clearTimeout(fallbackTimer);
    cancelTask = onNextTask(cb);
  });
  // A synchronous rAF shim may already have run the frame.
  if (!frameRan) {
    fallbackTimer = setTimeout(() => {
      cancelFrame();
      (onFallback ?? cb)();
    }, fallbackMs);
  }
  return () => {
    clearTimeout(fallbackTimer);
    cancelFrame();
    cancelTask?.();
  };
}

export function markAfterPaint(op: OperationHandle | undefined): Cancel {
  if (!op || op.isDone()) return () => undefined;
  return afterPaint(() => op.markFirstVisible(false), {
    onFallback: () => op.markFirstVisible(true),
  });
}
