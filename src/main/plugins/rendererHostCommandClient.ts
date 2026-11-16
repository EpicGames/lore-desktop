// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-side IPC client for the streaming host-command bridge.
// streamRendererHostCommand opens a streaming invoke over
// HOST_COMMAND_STREAM_INVOKE / HOST_COMMAND_STREAM_FRAME /
// HOST_COMMAND_STREAM_CANCEL, mirroring the plugin-channel protocol
// (call-next / call-error / call-complete / call-cancel).
// Used by bridge.ts startRun() tier 4 for renderer-domain commands.

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

import type { BrowserWindow, IpcMain, IpcMainEvent } from "electron";

const STREAM_INACTIVITY_TIMEOUT_MS = 30_000;

// Streaming state: per-callId pending entry with callbacks + inactivity timer.
interface PendingStream {
  next(value: unknown): void;
  error(err: Error): void;
  complete(): void;
  timer: ReturnType<typeof setTimeout>;
}

let streamAttached = false;
let streamMainWindowRef: BrowserWindow | null = null;
let streamNextId = 1;
const pendingStreams: Record<string, PendingStream> = Object.create(null);

export interface RendererHostCommandClientHandle {
  shutdown(): void;
}

export function attachRendererHostCommandClient(
  ipcMain: IpcMain,
  mainWindow: BrowserWindow
): RendererHostCommandClientHandle {
  if (streamAttached) {
    log.warn(
      "[plugins] rendererHostCommandClient already attached; ignoring duplicate attach"
    );
    return { shutdown: shutdownCurrent };
  }

  // Streaming frame listener
  streamAttached = true;
  streamMainWindowRef = mainWindow;
  const expectedSenderId = mainWindow.webContents.id;

  const frameHandler = (event: IpcMainEvent | unknown, payload: unknown) => {
    // Sender-pinning: reject frames from foreign webContents.
    const senderId = (event as { sender?: { id?: number } } | undefined)?.sender
      ?.id;
    if (senderId !== expectedSenderId) return;

    const frame = payload as {
      callId?: string;
      kind?: string;
      value?: unknown;
      error?: string;
    } | null;
    if (!frame || typeof frame.callId !== "string") return;

    const entry = pendingStreams[frame.callId];
    if (!entry) return;

    if (frame.kind === "call-next") {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(
        () => handleStreamInactivityTimeout(frame.callId!),
        STREAM_INACTIVITY_TIMEOUT_MS
      );
      entry.next(frame.value);
      return;
    }
    if (frame.kind === "call-error") {
      cleanupStream(frame.callId);
      entry.error(
        new Error(
          typeof frame.error === "string"
            ? frame.error
            : "unknown streaming error"
        )
      );
      return;
    }
    if (frame.kind === "call-complete") {
      cleanupStream(frame.callId);
      entry.complete();
      return;
    }
  };

  ipcMain.on(ipcEvent.HOST_COMMAND_STREAM_FRAME, frameHandler);

  // Stash the handler ref for shutdown cleanup.
  streamFrameHandler = frameHandler;
  streamIpcMainRef = ipcMain;

  return { shutdown: shutdownCurrent };
}

let streamFrameHandler: ((event: unknown, payload: unknown) => void) | null =
  null;
let streamIpcMainRef: IpcMain | null = null;

function handleStreamInactivityTimeout(callId: string): void {
  const entry = pendingStreams[callId];
  if (!entry) return;
  delete pendingStreams[callId];
  // Send cancel to renderer so it aborts the generator.
  sendStreamCancel(callId);
  entry.error(
    new Error(
      `streaming host command "${callId}" timed out (inactivity, ${STREAM_INACTIVITY_TIMEOUT_MS}ms)`
    )
  );
}

function cleanupStream(callId: string): void {
  const entry = pendingStreams[callId];
  if (!entry) return;
  clearTimeout(entry.timer);
  delete pendingStreams[callId];
}

function sendStreamCancel(callId: string): void {
  if (
    !streamMainWindowRef ||
    streamMainWindowRef.isDestroyed() ||
    streamMainWindowRef.webContents.isDestroyed()
  ) {
    return;
  }
  try {
    streamMainWindowRef.webContents.send(ipcEvent.HOST_COMMAND_STREAM_CANCEL, {
      callId,
    });
  } catch {
    // Window destroyed mid-send — benign.
  }
}

function shutdownCurrent(): void {
  // Drain all pending streams with a clear error.
  for (const callId of Object.keys(pendingStreams)) {
    const entry = pendingStreams[callId];
    clearTimeout(entry.timer);
    delete pendingStreams[callId];
    entry.error(
      new Error("rendererHostCommandClient shut down before stream completed")
    );
  }
  if (streamFrameHandler && streamIpcMainRef) {
    streamIpcMainRef.removeListener(
      ipcEvent.HOST_COMMAND_STREAM_FRAME,
      streamFrameHandler
    );
  }
  streamFrameHandler = null;
  streamIpcMainRef = null;
  streamAttached = false;
  streamMainWindowRef = null;
}

// Streaming invoke: opens a streaming renderer-domain command. Returns a
// cancel handle. Callbacks: next per item, complete on done, error on failure.
// 30s inactivity timeout resets per call-next; cancel sends call-cancel and
// settles (does not reject).
export function streamRendererHostCommand(
  name: string,
  args: unknown,
  cbs: {
    next(value: unknown): void;
    error(err: Error): void;
    complete(): void;
  },
  callerPluginId?: string
): { cancel(): void } {
  if (!streamAttached || !streamMainWindowRef) {
    cbs.error(
      new Error(
        "rendererHostCommandClient is not attached; call attachRendererHostCommandClient first"
      )
    );
    return { cancel: () => {} };
  }
  const win = streamMainWindowRef;
  if (win.isDestroyed() || win.webContents.isDestroyed()) {
    cbs.error(
      new Error(
        "rendererHostCommandClient cannot stream: mainWindow is destroyed"
      )
    );
    return { cancel: () => {} };
  }

  const callId = `hcs-${streamNextId++}`;
  const timer = setTimeout(
    () => handleStreamInactivityTimeout(callId),
    STREAM_INACTIVITY_TIMEOUT_MS
  );
  pendingStreams[callId] = { ...cbs, timer };

  try {
    win.webContents.send(ipcEvent.HOST_COMMAND_STREAM_INVOKE, {
      callId,
      name,
      args,
      callerPluginId,
    });
  } catch (e) {
    cleanupStream(callId);
    cbs.error(e instanceof Error ? e : new Error(String(e)));
    return { cancel: () => {} };
  }

  let cancelled = false;
  return {
    cancel() {
      if (cancelled) return;
      cancelled = true;
      const entry = pendingStreams[callId];
      if (!entry) return;
      cleanupStream(callId);
      sendStreamCancel(callId);
      // cancel settles — does not reject. The caller's complete() is NOT
      // called (matches the StreamHandle contract where cancel resolves
      // the handle without firing callbacks).
    },
  };
}
