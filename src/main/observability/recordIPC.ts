// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";
import { isIpcStepChannel, isStepName } from "@shared/observabilityOperations";
import log from "electron-log";

import type { OperationStep } from "./types";

type RecordListener = (event: Electron.IpcMainEvent, payload: unknown) => void;

type RepositoryContextFields = {
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
};

type SettledOutcome = "ok" | "error" | "cancelled";
type FirstUsableScreen = "tree" | "repositoryList";
export type MetaChangeOutcome =
  | "received"
  | "droppedOwnWrite"
  | "droppedInFlight";

// senderId is the webContents id as a string, or "unknown"; operation ids are
// only honoured for the sender they were issued to.
export interface ObservabilityRecordHandlers {
  onCommandHandled(commandId: string, handledAt: number): void;
  onRepositoryContext(payload: RepositoryContextFields): void;
  onOperationStep(
    senderId: string,
    operationId: string,
    step: OperationStep
  ): void;
  onOperationJoined(
    senderId: string,
    operationId: string,
    commandId: string
  ): void;
  onOperationCached(senderId: string, operationId: string): void;
  onOperationFirstVisible(
    senderId: string,
    operationId: string,
    at: number,
    fallback: boolean
  ): void;
  onOperationSettled(
    senderId: string,
    operationId: string,
    outcome: SettledOutcome,
    at: number
  ): void;
  onOperationSuperseded(
    senderId: string,
    operationId: string,
    by: string
  ): void;
  onFirstUsable(senderId: string, at: number, screen: FirstUsableScreen): void;
  onStateSaveSend(sendMs: number): void;
  onMetaChange(outcome: MetaChangeOutcome): void;
}

export interface ObservabilityRecordOptions {
  now?: () => number;
  log?: { warn(...a: unknown[]): void };
  capacity?: number;
  refillPerSecond?: number;
}

type ParsedRecord =
  | { kind: "commandHandled"; commandId: string; handledAt: number }
  | { kind: "repositoryContext"; fields: RepositoryContextFields }
  | { kind: "operationStep"; operationId: string; step: OperationStep }
  | { kind: "operationJoined"; operationId: string; commandId: string }
  | { kind: "operationCached"; operationId: string }
  | {
      kind: "operationFirstVisible";
      operationId: string;
      at: number;
      fallback: boolean;
    }
  | {
      kind: "operationSettled";
      operationId: string;
      outcome: SettledOutcome;
      at: number;
    }
  | { kind: "operationSuperseded"; operationId: string; by: string }
  | { kind: "firstUsable"; at: number; screen: FirstUsableScreen }
  | { kind: "stateSaveSend"; sendMs: number }
  | { kind: "metaChange"; outcome: MetaChangeOutcome };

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
const OPAQUE_ID = /^[0-9A-Za-z_-]{1,64}$/;
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

function isSettledOutcome(v: unknown): v is SettledOutcome {
  return v === "ok" || v === "error" || v === "cancelled";
}

function isFirstUsableScreen(v: unknown): v is FirstUsableScreen {
  return v === "tree" || v === "repositoryList";
}

function isMetaChangeOutcome(v: unknown): v is MetaChangeOutcome {
  return v === "received" || v === "droppedOwnWrite" || v === "droppedInFlight";
}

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

function isOpaqueId(value: unknown): value is string {
  return typeof value === "string" && OPAQUE_ID.test(value);
}

function isMark(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isDuration(value: unknown): value is number {
  return isMark(value) && value >= 0 && value <= MAX_DURATION_MS;
}

function parseStep(value: unknown): OperationStep | null {
  if (typeof value !== "object" || value === null) return null;
  const s = value as Record<string, unknown>;
  const { durationMs, startOffsetMs } = s;
  if (!isDuration(durationMs) || !isDuration(startOffsetMs)) return null;
  if (s.type === "step" && isStepName(s.name)) {
    return { type: "step", name: s.name, durationMs, startOffsetMs };
  }
  if (
    s.type === "ipc" &&
    isIpcStepChannel(s.channel) &&
    typeof s.ok === "boolean"
  ) {
    return {
      type: "ipc",
      channel: s.channel,
      durationMs,
      startOffsetMs,
      ok: s.ok,
    };
  }
  return null;
}

// Rebuilt from checked fields only, so extra keys never travel further.
function parseOperationRecord(r: Record<string, unknown>): ParsedRecord | null {
  const { operationId } = r;
  if (!isOpaqueId(operationId)) return null;
  switch (r.kind) {
    case "operationStep": {
      const step = parseStep(r.step);
      return step ? { kind: "operationStep", operationId, step } : null;
    }
    case "operationJoined":
      return isOpaqueId(r.commandId)
        ? { kind: "operationJoined", operationId, commandId: r.commandId }
        : null;
    case "operationCached":
      return { kind: "operationCached", operationId };
    case "operationFirstVisible":
      return isMark(r.at) && typeof r.fallback === "boolean"
        ? {
            kind: "operationFirstVisible",
            operationId,
            at: r.at,
            fallback: r.fallback,
          }
        : null;
    case "operationSettled":
      return isMark(r.at) && isSettledOutcome(r.outcome)
        ? {
            kind: "operationSettled",
            operationId,
            outcome: r.outcome,
            at: r.at,
          }
        : null;
    case "operationSuperseded":
      return isOpaqueId(r.by)
        ? { kind: "operationSuperseded", operationId, by: r.by }
        : null;
    default:
      return null;
  }
}

function parseRecord(payload: unknown): ParsedRecord | null {
  if (typeof payload !== "object" || payload === null) return null;
  if (Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  switch (record.kind) {
    case "commandHandled":
      return parseCommandHandled(record);
    case "repositoryContext":
      return parseRepositoryContext(record);
    case "firstUsable":
      return isMark(record.at) && isFirstUsableScreen(record.screen)
        ? { kind: "firstUsable", at: record.at, screen: record.screen }
        : null;
    case "stateSaveSend":
      return isDuration(record.sendMs)
        ? { kind: "stateSaveSend", sendMs: record.sendMs }
        : null;
    case "metaChange":
      return isMetaChangeOutcome(record.outcome)
        ? { kind: "metaChange", outcome: record.outcome }
        : null;
    default:
      return parseOperationRecord(record);
  }
}

function dispatch(
  handlers: ObservabilityRecordHandlers,
  senderId: string,
  parsed: ParsedRecord
): void {
  switch (parsed.kind) {
    case "commandHandled":
      return handlers.onCommandHandled(parsed.commandId, parsed.handledAt);
    case "repositoryContext":
      return handlers.onRepositoryContext(parsed.fields);
    case "operationStep":
      return handlers.onOperationStep(
        senderId,
        parsed.operationId,
        parsed.step
      );
    case "operationJoined":
      return handlers.onOperationJoined(
        senderId,
        parsed.operationId,
        parsed.commandId
      );
    case "operationCached":
      return handlers.onOperationCached(senderId, parsed.operationId);
    case "operationFirstVisible":
      return handlers.onOperationFirstVisible(
        senderId,
        parsed.operationId,
        parsed.at,
        parsed.fallback
      );
    case "operationSettled":
      return handlers.onOperationSettled(
        senderId,
        parsed.operationId,
        parsed.outcome,
        parsed.at
      );
    case "operationSuperseded":
      return handlers.onOperationSuperseded(
        senderId,
        parsed.operationId,
        parsed.by
      );
    case "firstUsable":
      return handlers.onFirstUsable(senderId, parsed.at, parsed.screen);
    case "stateSaveSend":
      return handlers.onStateSaveSend(parsed.sendMs);
    case "metaChange":
      return handlers.onMetaChange(parsed.outcome);
  }
}

export function createSenderRateLimiter(opts: {
  now: () => number;
  capacity: number;
  refillPerSecond: number;
}) {
  const { now, capacity, refillPerSecond } = opts;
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

  return { stateFor, takeToken };
}

export function initObservabilityRecordIPC(
  ipcMain: Pick<Electron.IpcMain, "on" | "removeListener">,
  handlers: ObservabilityRecordHandlers,
  opts: ObservabilityRecordOptions = {}
): void {
  shutdownObservabilityRecordIPC();
  const now = opts.now ?? Date.now;
  const logger = opts.log ?? log;
  const { stateFor, takeToken } = createSenderRateLimiter({
    now,
    capacity: opts.capacity ?? DEFAULT_CAPACITY,
    refillPerSecond: opts.refillPerSecond ?? DEFAULT_REFILL_PER_SECOND,
  });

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
      dispatch(handlers, key, parsed);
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
