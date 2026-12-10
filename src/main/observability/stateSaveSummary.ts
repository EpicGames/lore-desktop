// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { OBSERVABILITY_SCHEMA_VERSION } from "./types";

import type { PhaseStats, StateSaveSummaryRecord } from "./types";

const KB = 1024;
const MB = 1024 * KB;

function sizeBucket(
  bytes: number | undefined
): StateSaveSummaryRecord["sizeBucket"] {
  if (bytes === undefined) return "unknown";
  if (bytes < 100 * KB) return "<100KB";
  if (bytes < MB) return "100KB-1MB";
  if (bytes < 10 * MB) return "1MB-10MB";
  return ">10MB";
}

// Nearest rank: the smallest sample with at least p of the samples at or below it.
function nearestRank(sorted: number[], p: number): number {
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1];
}

function statsOf(samples: number[]): PhaseStats | undefined {
  if (samples.length === 0) return undefined;
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50: nearestRank(sorted, 0.5),
    p95: nearestRank(sorted, 0.95),
    max: sorted[sorted.length - 1],
  };
}

function isSample(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

export function createStateSaveSummary(deps: {
  emit(r: StateSaveSummaryRecord): void;
  nowIso(): string;
  cap?: number;
}) {
  const cap = Math.max(1, deps.cap ?? 1000);
  let send: number[] = [];
  let stringify: number[] = [];
  let write: number[] = [];
  let maxBytes: number | undefined;

  // Sends come from the renderer and writes from main, so the two series can
  // differ in length; count is the longer one, which is what the cap bounds.
  const count = () => Math.max(send.length, stringify.length);

  function flush(reason: StateSaveSummaryRecord["reason"]): void {
    if (count() === 0) return;
    const record: StateSaveSummaryRecord = {
      kind: "stateSaveSummary",
      schemaVersion: OBSERVABILITY_SCHEMA_VERSION,
      timestamp: deps.nowIso(),
      count: count(),
      sizeBucket: sizeBucket(maxBytes),
      reason,
    };
    const sendMs = statsOf(send);
    const stringifyMs = statsOf(stringify);
    const writeMs = statsOf(write);
    if (sendMs) record.sendMs = sendMs;
    if (stringifyMs) record.stringifyMs = stringifyMs;
    if (writeMs) record.writeMs = writeMs;
    send = [];
    stringify = [];
    write = [];
    maxBytes = undefined;
    try {
      deps.emit(record);
    } catch {
      // A sink fault must not reach the save it measures.
    }
  }

  function flushIfFull(): void {
    if (count() >= cap) flush("cap");
  }

  return {
    addSend(ms: number): void {
      if (!isSample(ms)) return;
      send.push(ms);
      flushIfFull();
    },

    addWrite(t: { stringifyMs: number; writeMs: number; bytes: number }): void {
      const { stringifyMs, writeMs, bytes } = t;
      if (!isSample(stringifyMs) || !isSample(writeMs) || !isSample(bytes)) {
        return;
      }
      stringify.push(stringifyMs);
      write.push(writeMs);
      maxBytes = Math.max(maxBytes ?? 0, bytes);
      flushIfFull();
    },

    flush,
  };
}
