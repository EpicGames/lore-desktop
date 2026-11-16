// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared shape for main-side singleton IPC clients that pair monotonic-id
// request/reply on a dedicated channel pair. Consumers today:
//   - rendererHostCommandClient (host:* commands; envelope { name, args })
//   - mainRepositoryClient (bridge.repository reads; envelope { pluginId,
//     method, args })
//
// The factory owns the pending map, id allocator, attached flag, reply
// handler (sender-pinning + throttled malformed-reply warn), timeout,
// destroyed-window guard, and drain-on-shutdown; consumers compose a thin
// envelope shape + label.
//
// Sender-pinning defaults true so foreign webContents (devtools, child
// windows, future sibling renderers) can't inject replies into a pending
// request.

import log from "electron-log";

import type { BrowserWindow, IpcMain, IpcMainEvent } from "electron";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface ReplyEnvelope {
  id: number;
  result?: unknown;
  error?: string;
}

export interface CreateMainSideIpcClientOptions {
  ipcMain: IpcMain;
  mainWindow: BrowserWindow;
  invokeChannel: string;
  replyChannel: string;
  // Prefix for log messages and the default timeout/shutdown error text.
  // Example: "rendererHostCommandClient" or "mainRepositoryClient".
  label: string;
  timeoutMs?: number;
  senderPinning?: boolean;
}

export interface MainSideIpcClientHandle {
  // Send an envelope body (the factory injects `id`). Returns a promise that
  // resolves with the reply result or rejects on error / timeout / shutdown.
  // `timeoutMessage` overrides the default timeout error text; useful when
  // the caller wants method-name context in the message.
  invoke(
    body: Record<string, unknown>,
    options?: { timeoutMessage?: string }
  ): Promise<unknown>;
  shutdown(): void;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const MALFORMED_WARN_THROTTLE_MS = 60_000;

export function createMainSideIpcClient(
  opts: CreateMainSideIpcClientOptions
): MainSideIpcClientHandle {
  const {
    ipcMain,
    mainWindow,
    invokeChannel,
    replyChannel,
    label,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    senderPinning = true,
  } = opts;

  let attached = true;
  let mainWindowRef: BrowserWindow | null = mainWindow;
  let nextId = 1;
  const pending: Record<number, PendingRequest> = {};

  const expectedSenderId = senderPinning ? mainWindow.webContents.id : null;
  let lastMalformedWarnAt = 0;
  function warnMalformedThrottled(message: string): void {
    const now = Date.now();
    if (now - lastMalformedWarnAt < MALFORMED_WARN_THROTTLE_MS) return;
    lastMalformedWarnAt = now;
    log.warn(message);
  }

  const replyHandler = (event: IpcMainEvent | unknown, payload: unknown) => {
    if (expectedSenderId !== null) {
      const senderId = (event as { sender?: { id?: number } } | undefined)
        ?.sender?.id;
      // Strict pinning: an event without a sender id is treated as foreign.
      // Real Electron always sets `event.sender.id`; an undefined value
      // means a synthetic event or version skew, neither of which satisfies
      // the requested sender-id match.
      if (senderId !== expectedSenderId) {
        warnMalformedThrottled(
          `[plugins] ${label} ignoring reply from foreign sender (id=${senderId ?? "(undefined)"}, expected=${expectedSenderId})`
        );
        return;
      }
    }
    const env = payload as ReplyEnvelope | null | undefined;
    if (!env || typeof env.id !== "number") {
      warnMalformedThrottled(`[plugins] ${label} received malformed reply`);
      return;
    }
    const slot = pending[env.id];
    if (!slot) {
      // Late or duplicate reply — already settled by timeout or shutdown.
      log.debug(`[plugins] ${label} ignoring reply for unknown id ${env.id}`);
      return;
    }
    clearTimeout(slot.timer);
    delete pending[env.id];
    if (env.error !== undefined) {
      slot.reject(new Error(env.error));
    } else {
      slot.resolve(env.result);
    }
  };

  ipcMain.on(replyChannel, replyHandler);

  function invoke(
    body: Record<string, unknown>,
    options?: { timeoutMessage?: string }
  ): Promise<unknown> {
    if (!attached || !mainWindowRef) {
      return Promise.reject(new Error(`${label} is not attached`));
    }
    const window = mainWindowRef;
    if (window.isDestroyed() || window.webContents.isDestroyed()) {
      return Promise.reject(
        new Error(`${label} cannot send: mainWindow is destroyed`)
      );
    }

    const id = nextId++;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        const slot = pending[id];
        if (!slot) return;
        delete pending[id];
        slot.reject(
          new Error(
            options?.timeoutMessage ??
              `${label} timed out waiting for renderer reply after ${timeoutMs}ms`
          )
        );
      }, timeoutMs);
      pending[id] = { resolve, reject, timer };

      try {
        window.webContents.send(invokeChannel, { id, ...body });
      } catch (e) {
        clearTimeout(timer);
        delete pending[id];
        const err = e instanceof Error ? e : new Error(String(e));
        reject(err);
      }
    });
  }

  function shutdown(): void {
    if (!attached) return;
    ipcMain.removeListener(replyChannel, replyHandler);
    for (const idStr of Object.keys(pending)) {
      const id = Number(idStr);
      const slot = pending[id];
      clearTimeout(slot.timer);
      slot.reject(new Error(`${label} shut down before reply arrived`));
      delete pending[id];
    }
    attached = false;
    mainWindowRef = null;
  }

  return { invoke, shutdown };
}
