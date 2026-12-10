// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hiResNow } from "@renderer/utils/hiResNow";

import type {
  IpcStepChannel,
  MetaChangeKind,
  OperationKind,
  OperationTrigger,
  StepName,
} from "@shared/observabilityOperations";

type SettleOutcome = "ok" | "error" | "cancelled";

type OperationStep =
  | { type: "step"; name: StepName; durationMs: number; startOffsetMs: number }
  | {
      type: "ipc";
      channel: IpcStepChannel;
      durationMs: number;
      startOffsetMs: number;
      ok: boolean;
    };

type OperationRecordPayload =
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
      outcome: SettleOutcome;
      at: number;
    }
  | { kind: "operationSuperseded"; operationId: string; by: string };

interface OpenOperationRequest {
  key: string;
  kind: OperationKind;
  trigger: OperationTrigger;
  cause?: string;
  metaKinds?: MetaChangeKind[];
}

// Local view of the preload bridge: every member is optional because an older
// preload, a plugin host or a test may lack it.
interface OperationBridge {
  openObservabilityOperation?: (
    request: OpenOperationRequest
  ) => Promise<boolean>;
  recordObservability?: (payload: OperationRecordPayload) => void;
}

export interface OperationHandle {
  readonly kind: OperationKind | undefined;
  readonly trigger: OperationTrigger | undefined;
  id(): string | undefined;
  step<T>(name: StepName, fn: () => T): T;
  ipc<T>(channel: IpcStepChannel, call: () => Promise<T>): Promise<T>;
  joined(commandId: string): void;
  cached(): void;
  markFirstVisible(fallback?: boolean): void;
  settle(outcome: SettleOutcome): void;
  supersededBy(other: OperationHandle): void;
  isDone(): boolean;
  whenFirstVisible(): Promise<boolean>;
  settleWhenVisible(outcome: SettleOutcome, timeoutMs?: number): void;
}

// A record is emitted at settle, so an "ok" settle waits this long for a late
// first-visible mark that would otherwise be lost.
const SETTLE_WHEN_VISIBLE_TIMEOUT_MS = 5000;

function bridge(): OperationBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return window.api as unknown as OperationBridge | undefined;
}

function send(payload: OperationRecordPayload): void {
  try {
    bridge()?.recordObservability?.(payload);
  } catch {
    // Observability is best-effort.
  }
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

// 16 random bytes as base64url, 22 characters. getRandomValues, unlike
// randomUUID, does not need a secure context.
function generateKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// The key is cleared once main rejects the open; main drops records for an
// unbound key anyway, so this only saves the sends.
interface HandleState {
  key: string | undefined;
}

function createHandle(
  kind: OperationKind | undefined,
  trigger: OperationTrigger | undefined,
  state: HandleState,
  openedAt: number
): OperationHandle {
  // Set once settled or superseded; later records would land on an operation
  // main has already closed.
  let done = false;
  let firstVisibleMarked = false;
  let visibleWaiters: ((visible: boolean) => void)[] = [];
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let settleOnVisible = false;

  const resolveVisibleWaiters = (visible: boolean): void => {
    const waiters = visibleWaiters;
    visibleWaiters = [];
    for (const resolve of waiters) resolve(visible);
  };

  const finish = (): void => {
    done = true;
    settleOnVisible = false;
    if (settleTimer !== undefined) clearTimeout(settleTimer);
    settleTimer = undefined;
    resolveVisibleWaiters(false);
  };

  const settle = (outcome: SettleOutcome): void => {
    if (done) return;
    const at = hiResNow();
    post((operationId) => ({
      kind: "operationSettled",
      operationId,
      outcome,
      at,
    }));
    finish();
  };

  const post = (build: (id: string) => OperationRecordPayload): void => {
    if (state.key !== undefined) send(build(state.key));
  };

  const record = (step: OperationStep): void => {
    if (done) return;
    post((operationId) => ({ kind: "operationStep", operationId, step }));
  };

  return {
    kind,
    trigger,
    id: () => state.key,

    step<T>(name: StepName, fn: () => T): T {
      const start = hiResNow();
      const finish = (): void => {
        record({
          type: "step",
          name,
          durationMs: hiResNow() - start,
          startOffsetMs: start - openedAt,
        });
      };
      let result: T;
      try {
        result = fn();
      } catch (err) {
        finish();
        throw err;
      }
      if (isPromiseLike(result)) {
        // Observe without replacing: the caller gets the very promise fn made.
        result.then(finish, finish);
      } else {
        finish();
      }
      return result;
    },

    async ipc<T>(channel: IpcStepChannel, call: () => Promise<T>): Promise<T> {
      const start = hiResNow();
      const finish = (ok: boolean): void => {
        record({
          type: "ipc",
          channel,
          durationMs: hiResNow() - start,
          startOffsetMs: start - openedAt,
          ok,
        });
      };
      try {
        const value = await call();
        finish(true);
        return value;
      } catch (err) {
        finish(false);
        throw err;
      }
    },

    joined(commandId: string): void {
      if (done) return;
      post((operationId) => ({
        kind: "operationJoined",
        operationId,
        commandId,
      }));
    },

    cached(): void {
      if (done) return;
      post((operationId) => ({ kind: "operationCached", operationId }));
    },

    markFirstVisible(fallback = false): void {
      if (done || firstVisibleMarked) return;
      firstVisibleMarked = true;
      const at = hiResNow();
      post((operationId) => ({
        kind: "operationFirstVisible",
        operationId,
        at,
        fallback,
      }));
      resolveVisibleWaiters(true);
      if (settleOnVisible) settle("ok");
    },

    settle,

    supersededBy(other: OperationHandle): void {
      if (done) return;
      finish();
      const by = other.id();
      if (by === undefined) return;
      post((operationId) => ({ kind: "operationSuperseded", operationId, by }));
    },

    isDone: () => done,

    whenFirstVisible(): Promise<boolean> {
      if (firstVisibleMarked) return Promise.resolve(true);
      if (done) return Promise.resolve(false);
      return new Promise((resolve) => visibleWaiters.push(resolve));
    },

    settleWhenVisible(
      outcome: SettleOutcome,
      timeoutMs = SETTLE_WHEN_VISIBLE_TIMEOUT_MS
    ): void {
      if (done) return;
      if (outcome !== "ok" || firstVisibleMarked) {
        settle(outcome);
        return;
      }
      if (settleOnVisible) return;
      settleOnVisible = true;
      settleTimer = setTimeout(() => settle("ok"), timeoutMs);
    },
  };
}

function requestOpen(request: OpenOperationRequest, state: HandleState): void {
  const goInert = (): void => {
    state.key = undefined;
  };
  try {
    const open = bridge()?.openObservabilityOperation;
    if (typeof open !== "function") {
      goInert();
      return;
    }
    open(request).then((accepted) => {
      if (!accepted) goInert();
    }, goInert);
  } catch {
    goInert();
  }
}

export function openOperation(
  kind: OperationKind,
  trigger: OperationTrigger,
  opts?: { cause?: OperationHandle; metaKinds?: MetaChangeKind[] }
): OperationHandle {
  const openedAt = hiResNow();
  const key = generateKey();
  const state: HandleState = { key };
  const request: OpenOperationRequest = { key, kind, trigger };
  const cause = opts?.cause?.id();
  if (cause !== undefined) request.cause = cause;
  if (opts?.metaKinds) request.metaKinds = opts.metaKinds;
  // Not awaited: main binds the key on this message, and IPC from one frame
  // arrives in order, so it precedes every record sent with the key.
  requestOpen(request, state);
  return createHandle(kind, trigger, state, openedAt);
}

// Shared by every caller, so the additions are constant rather than stateful:
// one caller's settle must not change what another reads.
export const NOOP_OPERATION: OperationHandle = {
  ...createHandle(undefined, undefined, { key: undefined }, 0),
  isDone: () => false,
  whenFirstVisible: () => Promise.resolve(false),
  settleWhenVisible: () => undefined,
};
