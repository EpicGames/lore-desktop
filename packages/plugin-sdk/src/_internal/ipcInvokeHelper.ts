// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared request/reply helper for the renderer-side PluginBridge transports.
// Owns the IPC primitives: error envelope, in-flight promise tracking,
// cancel-on-dispose, fire-and-forget logging fallback.
//
// One instance per bridge (per plugin). Transports compose against the same
// handle, so a single bridge.dispose() rejects every in-flight invoke and
// nothing leaks across dispose.

// Forward-compat seam. Kept minimal — `send`/`on` are per-backend primitives
// the helper doesn't use, so they don't belong here.
export interface IpcInvokeBackend {
  invoke(channel: string, envelope: unknown): Promise<unknown>;
}

export interface IpcInvokeOptions {
  // When true, swallow any rejection (logging it) and resolve `undefined`.
  // For transports whose public contract is synchronous (`log`,
  // `contributions.add`) and can't surface a rejection to the caller.
  fireAndForget?: boolean;
  // Operation label for wrapped error messages. Falls back to the channel name.
  description?: string;
}

export interface IpcInvokeHelper {
  invoke<T>(
    channel: string,
    envelope: unknown,
    opts?: IpcInvokeOptions
  ): Promise<T>;
  dispose(): void;
  pendingCount(): number;
}

export interface CreateIpcInvokeHelperDeps {
  ipc: IpcInvokeBackend;
  pluginId: string;
  logger?: { warn: (msg: string) => void };
}

interface PendingEntry {
  op: string;
  reject: (err: Error) => void;
}

export function createIpcInvokeHelper(
  deps: CreateIpcInvokeHelperDeps
): IpcInvokeHelper {
  const { ipc, pluginId } = deps;
  const logger = deps.logger ?? console;

  let nextId = 1;
  const pending: Record<number, PendingEntry> = {};
  let disposed = false;

  function wrapError(op: string, underlying: unknown): Error {
    const cause = underlying instanceof Error ? underlying : undefined;
    const message =
      underlying instanceof Error
        ? underlying.message
        : typeof underlying === "string"
          ? underlying
          : String(underlying);
    return new Error(`[${pluginId}] ${op}: ${message}`, { cause });
  }

  function invoke<T>(
    channel: string,
    envelope: unknown,
    opts?: IpcInvokeOptions
  ): Promise<T> {
    const op = opts?.description ?? channel;
    const fireAndForget = opts?.fireAndForget;

    if (disposed) {
      // After dispose, every new invoke rejects synchronously — same error
      // shape as the in-flight rejection path.
      const err = wrapError(op, "bridge disposed");
      if (fireAndForget) {
        logger.warn(err.message);
        return Promise.resolve(undefined as T);
      }
      return Promise.reject(err);
    }

    const id = nextId++;
    const corePromise = new Promise<T>((resolve, reject) => {
      pending[id] = { op, reject };
      ipc.invoke(channel, envelope).then(
        (value) => {
          // Late reply that landed after dispose() removed our slot — drop it;
          // the listener is gone so the reply has nowhere to go.
          if (!pending[id]) return;
          delete pending[id];
          resolve(value as T);
        },
        (err: unknown) => {
          if (!pending[id]) return;
          delete pending[id];
          reject(wrapError(op, err));
        }
      );
    });

    if (fireAndForget) {
      return corePromise.catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn(message);
        return undefined as T;
      });
    }

    return corePromise;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const idStr of Object.keys(pending)) {
      const id = Number(idStr);
      const entry = pending[id];
      delete pending[id];
      entry.reject(wrapError(entry.op, "bridge disposed"));
    }
  }

  function pendingCount(): number {
    return Object.keys(pending).length;
  }

  return { invoke, dispose, pendingCount };
}
