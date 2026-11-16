// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { DEBUG_DUMP_ENABLED } from "./captureConsole";

import type { Action } from "@reduxjs/toolkit";

interface IEventEntry {
  timestamp: string;
  type: string;
  payload: unknown;
}

interface IActionEntry {
  timestamp: string;
  type: string;
  payload: unknown;
}

interface IPendingRequest {
  id: string;
  type: string;
  params: unknown;
  startedAt: string;
}

const MAX_EVENTS = 50;
const MAX_ACTIONS = 50;

const recentEvents: IEventEntry[] = [];
const recentActions: IActionEntry[] = [];
const pendingRequests: Map<string, IPendingRequest> = new Map();

const sanitizePayload = (payload: unknown): unknown => {
  if (payload === undefined || payload === null) {
    return payload;
  }

  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length > 10000) {
      return { _truncated: true, _size: serialized.length };
    }
    return JSON.parse(serialized);
  } catch {
    return { _unserializable: true, _type: typeof payload };
  }
};

export const recordEvent = (type: string, payload: unknown): void => {
  if (!DEBUG_DUMP_ENABLED) return;

  recentEvents.push({
    timestamp: new Date().toISOString(),
    type,
    payload: sanitizePayload(payload),
  });

  if (recentEvents.length > MAX_EVENTS) {
    recentEvents.shift();
  }
};

export const recordAction = (action: Action): void => {
  if (!DEBUG_DUMP_ENABLED) return;

  recentActions.push({
    timestamp: new Date().toISOString(),
    type: action.type,
    payload: sanitizePayload((action as { payload?: unknown }).payload),
  });

  if (recentActions.length > MAX_ACTIONS) {
    recentActions.shift();
  }
};

export const trackPendingRequest = (
  id: string,
  type: string,
  params: unknown
): void => {
  if (!DEBUG_DUMP_ENABLED) return;

  pendingRequests.set(id, {
    id,
    type,
    params: sanitizePayload(params),
    startedAt: new Date().toISOString(),
  });
};

export const completePendingRequest = (id: string): void => {
  if (!DEBUG_DUMP_ENABLED) return;

  pendingRequests.delete(id);
};

export const getEventHistory = (): {
  recentEvents: IEventEntry[];
  recentActions: IActionEntry[];
  pendingRequests: IPendingRequest[];
} => {
  if (!DEBUG_DUMP_ENABLED) {
    return { recentEvents: [], recentActions: [], pendingRequests: [] };
  }

  return {
    recentEvents: [...recentEvents],
    recentActions: [...recentActions],
    pendingRequests: Array.from(pendingRequests.values()),
  };
};

export const clearEventHistory = (): void => {
  if (!DEBUG_DUMP_ENABLED) return;

  recentEvents.length = 0;
  recentActions.length = 0;
  pendingRequests.clear();
};

export const createDebugMiddleware = () => {
  if (!DEBUG_DUMP_ENABLED) {
    return () => (next: (action: Action) => unknown) => (action: Action) =>
      next(action);
  }

  return () => (next: (action: Action) => unknown) => (action: Action) => {
    recordAction(action);
    return next(action);
  };
};
