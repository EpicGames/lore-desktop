// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Producer-side same-tick coalescer for per-plugin transport ports.
//
// Calling convention contract: enqueue(channel, payload) accepts a SINGLE
// application-event object as `payload` — never an array. The batcher
// coalesces N same-tick enqueue calls into ONE PortMessage with
// `payloads: [item1, ..., itemN]` (single-level array). Callers with an
// array MUST iterate and call enqueue once per item; passing an array as
// `payload` produces an array-of-arrays on the wire and is a bug.
//
// Flush: the first enqueue per empty -> non-empty transition schedules a
// queueMicrotask flush; same-tick enqueues append to the pending buffer.
//
// Safety cap: default 1000 payloads per PortMessage. The 1001st enqueue
// forces a synchronous flush of items 1..1000 before the push, then starts
// the next batch; emit order is preserved across the split.
//
// Two-layer batching with the 16ms eventDispatcher: that subscriber-side
// batcher hands rendererBridgeServer a pre-batched array every 16ms; the
// caller iterates and enqueues per item, and this producer-side batcher
// coalesces those into one wire message in the following microtask.

import type { PluginPort, PortMessage } from "@lore-vcs/desktop-plugins-sdk";

export interface PortBatcherOptions {
  pluginId: string;
  // Maximum payloads per PortMessage. Default 1000.
  safetyCap?: number;
  // Threshold above which dev-mode flushes log a per-batch line. Default 5.
  logThreshold?: number;
}

export interface PortBatcher {
  enqueue(channel: string, payload: unknown): void;
  // Force-flush pending payloads synchronously. Used by deactivation to
  // drain in-flight events before the port closes.
  flushNow(): void;
  dispose(): void;
}

const DEFAULT_SAFETY_CAP = 1000;
const DEFAULT_LOG_THRESHOLD = 5;
const LOG_PREFIX = "[plugins/transport]";

// Dev-mode debug surface. Tracks per-plugin batch + payload totals for
// ad-hoc inspection from a debugger. Production builds skip initialisation so
// the global stays undefined and plugin authors can't depend on it.
export interface UrcPluginTransportDebug {
  batches: Record<
    string,
    {
      count: number;
      totalPayloads: number;
      channels: Record<string, { count: number; total: number }>;
    }
  >;
}

declare global {
  var __urcPluginTransport__: UrcPluginTransportDebug | undefined;
}

function isDevMode(): boolean {
  return process.env.NODE_ENV === "development";
}

function ensureDebugSurface(): UrcPluginTransportDebug | null {
  if (!isDevMode()) return null;
  if (!globalThis.__urcPluginTransport__) {
    globalThis.__urcPluginTransport__ = { batches: {} };
  }
  return globalThis.__urcPluginTransport__;
}

function recordBatch(
  surface: UrcPluginTransportDebug,
  pluginId: string,
  channel: string,
  count: number
): void {
  const perPlugin = (surface.batches[pluginId] ??= {
    count: 0,
    totalPayloads: 0,
    channels: {},
  });
  perPlugin.count += 1;
  perPlugin.totalPayloads += count;
  const perChannel = (perPlugin.channels[channel] ??= {
    count: 0,
    total: 0,
  });
  perChannel.count += 1;
  perChannel.total += count;
}

export function createPortBatcher(
  port: PluginPort,
  options: PortBatcherOptions
): PortBatcher {
  const safetyCap = options.safetyCap ?? DEFAULT_SAFETY_CAP;
  const logThreshold = options.logThreshold ?? DEFAULT_LOG_THRESHOLD;
  const pluginId = options.pluginId;

  const debugSurface = ensureDebugSurface();

  // Per-channel pending payloads, keyed by channel name. Null-prototype:
  // channel names are built from plugin-authored event keys, so a channel
  // named after a prototype member must not resolve to a function.
  const pending: Record<string, unknown[]> = Object.create(null);
  let flushScheduled = false;
  let disposed = false;

  function shipChannel(channel: string, payloads: unknown[]): void {
    if (disposed) return;
    if (payloads.length === 0) return;
    const envelope: PortMessage = {
      channel,
      payloads,
      pluginId,
    };
    try {
      port.postMessage(envelope);
      // Log only batches at/above the threshold so low-volume traffic doesn't
      // spam the console; the debug surface still records every batch in dev.
      if (debugSurface) {
        recordBatch(debugSurface, pluginId, channel, payloads.length);
        if (payloads.length >= logThreshold) {
          console.log(
            `${LOG_PREFIX} ${pluginId} received batch of ${payloads.length} events on channel "${channel}"`
          );
        }
      }
    } catch {
      // Port may be closed mid-flush (plugin deactivated between schedule and
      // drain). Drop silently — the receiver is gone.
    }
  }

  function flush(): void {
    flushScheduled = false;
    if (disposed) return;
    for (const channel of Object.keys(pending)) {
      const items = pending[channel];
      if (items.length === 0) continue;
      pending[channel] = [];
      shipChannel(channel, items);
    }
  }

  function scheduleFlush(): void {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flush);
  }

  return {
    enqueue(channel, payload) {
      if (disposed) return;
      let bucket = pending[channel];
      if (!bucket) {
        bucket = [];
        pending[channel] = bucket;
      }
      // At the cap, ship the current bucket synchronously and start a new one
      // so emit order is preserved across the split.
      if (bucket.length >= safetyCap) {
        pending[channel] = [];
        shipChannel(channel, bucket);
        bucket = [];
        pending[channel] = bucket;
      }
      bucket.push(payload);
      scheduleFlush();
    },
    flushNow() {
      flush();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const channel of Object.keys(pending)) {
        delete pending[channel];
      }
    },
  };
}
