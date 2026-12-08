// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

type RecordListener = (event: Electron.IpcMainEvent, payload: unknown) => void;

type RepositoryContextFields = {
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
};

export interface ObservabilityRecordHandlers {
  onCommandHandled(commandId: string, handledAt: number): void;
  onRepositoryContext(payload: RepositoryContextFields): void;
}

export interface ObservabilityRecordOptions {
  now?: () => number;
  log?: { warn(...a: unknown[]): void };
  capacity?: number;
  refillPerSecond?: number;
}

type ParsedRecord =
  | { kind: "commandHandled"; commandId: string; handledAt: number }
  | { kind: "repositoryContext"; fields: RepositoryContextFields };

interface SenderState {
  tokens: number;
  refilledAt: number;
  warnedAt: number;
}

const DEFAULT_CAPACITY = 300;
const DEFAULT_REFILL_PER_SECOND = 150;
const WARN_THROTTLE_MS = 60_000;
const MAX_COMMAND_ID_LENGTH = 64;
const COMMAND_ID_PATTERN = /^[0-9A-Za-z_-]+$/;
const MAX_CONTEXT_VALUE = 1e9;
const CONTEXT_FIELDS = ["fileCount", "headRevision", "branchCount"] as const;

let registered: {
  ipcMain: Pick<Electron.IpcMain, "on" | "removeListener">;
  listener: RecordListener;
} | null = null;

// The renderer and every plugin share window.api, so the sender is untrusted:
// only the declared shapes get through, and nothing here names a file, URL,
// root or command.
function parseCommandHandled(
  record: Record<string, unknown>
): ParsedRecord | null {
  const { commandId, handledAt } = record;
  if (
    typeof commandId !== "string" ||
    commandId.length === 0 ||
    commandId.length > MAX_COMMAND_ID_LENGTH ||
    !COMMAND_ID_PATTERN.test(commandId)
  ) {
    return null;
  }
  if (typeof handledAt !== "number" || !Number.isFinite(handledAt)) {
    return null;
  }
  return { kind: "commandHandled", commandId, handledAt };
}

function isContextValue(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_CONTEXT_VALUE
  );
}

// Fields are taken one by one so extra keys never travel further.
function parseRepositoryContext(
  record: Record<string, unknown>
): ParsedRecord | null {
  const fields: RepositoryContextFields = {};
  let any = false;
  for (const key of CONTEXT_FIELDS) {
    const value = record[key];
    if (isContextValue(value)) {
      fields[key] = value;
      any = true;
    }
  }
  return any ? { kind: "repositoryContext", fields } : null;
}

function parseRecord(payload: unknown): ParsedRecord | null {
  if (typeof payload !== "object" || payload === null) return null;
  if (Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (record.kind === "commandHandled") return parseCommandHandled(record);
  if (record.kind === "repositoryContext")
    return parseRepositoryContext(record);
  return null;
}

export function initObservabilityRecordIPC(
  ipcMain: Pick<Electron.IpcMain, "on" | "removeListener">,
  handlers: ObservabilityRecordHandlers,
  opts: ObservabilityRecordOptions = {}
): void {
  shutdownObservabilityRecordIPC();
  const now = opts.now ?? Date.now;
  const logger = opts.log ?? log;
  const capacity = opts.capacity ?? DEFAULT_CAPACITY;
  const refillPerSecond = opts.refillPerSecond ?? DEFAULT_REFILL_PER_SECOND;
  // Keyed by webContents id; dropped when that sender is destroyed so a
  // long session of reloaded views does not grow it.
  const senders: Record<string, SenderState> = Object.create(null);

  const stateFor = (sender: unknown, key: string): SenderState => {
    const existing = senders[key];
    if (existing) return existing;
    const state: SenderState = {
      tokens: capacity,
      refilledAt: now(),
      warnedAt: -Infinity,
    };
    senders[key] = state;
    const once = (sender as { once?: unknown } | undefined)?.once;
    if (typeof once === "function") {
      try {
        once.call(sender, "destroyed", () => {
          delete senders[key];
        });
      } catch {
        // A sender that cannot be watched keeps its state; it is bounded per
        // sender, so this is a small leak rather than a failure.
      }
    }
    return state;
  };

  const takeToken = (state: SenderState): boolean => {
    const at = now();
    const elapsed = Math.max(0, at - state.refilledAt);
    state.tokens = Math.min(
      capacity,
      state.tokens + (elapsed / 1000) * refillPerSecond
    );
    state.refilledAt = at;
    if (state.tokens < 1) return false;
    state.tokens -= 1;
    return true;
  };

  // Reason only: payload contents are untrusted and may carry paths.
  const warnRejected = (state: SenderState, key: string, reason: string) => {
    const at = now();
    if (at - state.warnedAt < WARN_THROTTLE_MS) return;
    state.warnedAt = at;
    logger.warn(
      `[observability] ${ipcEvent.OBSERVABILITY_RECORD} rejected from sender ${key}: ${reason}`
    );
  };

  const listener: RecordListener = (event, payload) => {
    try {
      const sender = (event as { sender?: unknown } | undefined)?.sender;
      const id = (sender as { id?: unknown } | undefined)?.id;
      const key = typeof id === "number" ? String(id) : "unknown";
      const state = stateFor(sender, key);
      if (!takeToken(state)) {
        warnRejected(state, key, "rate limited");
        return;
      }
      const parsed = parseRecord(payload);
      if (!parsed) {
        warnRejected(state, key, "malformed payload");
        return;
      }
      if (parsed.kind === "commandHandled") {
        handlers.onCommandHandled(parsed.commandId, parsed.handledAt);
      } else {
        handlers.onRepositoryContext(parsed.fields);
      }
    } catch (e) {
      logger.warn(
        `[observability] ${ipcEvent.OBSERVABILITY_RECORD} handler failed: ${(e as Error)?.message}`
      );
    }
  };

  ipcMain.on(ipcEvent.OBSERVABILITY_RECORD, listener);
  registered = { ipcMain, listener };
}

export function shutdownObservabilityRecordIPC(): void {
  if (!registered) return;
  registered.ipcMain.removeListener(
    ipcEvent.OBSERVABILITY_RECORD,
    registered.listener
  );
  registered = null;
}
