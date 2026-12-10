// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createStateSaveSummary } from "../stateSaveSummary";

function setup(cap?: number) {
  const emit = vi.fn();
  const summary = createStateSaveSummary({
    emit,
    nowIso: () => "2026-11-26T00:00:00.000Z",
    ...(cap === undefined ? {} : { cap }),
  });
  return { summary, emit };
}

const KB = 1024;
const MB = 1024 * KB;

describe("state-save summary", () => {
  it("reports nearest-rank p50, p95 and max per series", () => {
    const t = setup();
    for (let i = 1; i <= 20; i++) {
      t.summary.addSend(i);
      t.summary.addWrite({ stringifyMs: i * 2, writeMs: 21 - i, bytes: 10 });
    }
    t.summary.flush("quit");

    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit).toHaveBeenCalledWith({
      kind: "stateSaveSummary",
      schemaVersion: 1,
      timestamp: "2026-11-26T00:00:00.000Z",
      count: 20,
      sendMs: { p50: 10, p95: 19, max: 20 },
      stringifyMs: { p50: 20, p95: 38, max: 40 },
      writeMs: { p50: 10, p95: 19, max: 20 },
      sizeBucket: "<100KB",
      reason: "quit",
    });
  });

  it("uses the single sample for every statistic", () => {
    const t = setup();
    t.summary.addSend(7);
    t.summary.flush("quit");
    const record = t.emit.mock.calls[0][0];
    expect(record.sendMs).toEqual({ p50: 7, p95: 7, max: 7 });
    expect(record).not.toHaveProperty("writeMs");
    expect(record).not.toHaveProperty("stringifyMs");
    expect(record.sizeBucket).toBe("unknown");
  });

  it("emits with reason cap when the count reaches the cap, then starts over", () => {
    const t = setup(3);
    t.summary.addSend(1);
    t.summary.addSend(2);
    expect(t.emit).not.toHaveBeenCalled();
    t.summary.addSend(3);
    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit.mock.calls[0][0]).toMatchObject({ count: 3, reason: "cap" });

    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes: 1 });
    t.summary.flush("quit");
    expect(t.emit).toHaveBeenCalledTimes(2);
    expect(t.emit.mock.calls[1][0]).toMatchObject({ count: 1, reason: "quit" });
    expect(t.emit.mock.calls[1][0]).not.toHaveProperty("sendMs");
  });

  it("caps the write series too", () => {
    const t = setup(2);
    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes: 1 });
    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes: 1 });
    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit.mock.calls[0][0].reason).toBe("cap");
  });

  it.each([
    [0, "<100KB"],
    [100 * KB - 1, "<100KB"],
    [100 * KB, "100KB-1MB"],
    [MB - 1, "100KB-1MB"],
    [MB, "1MB-10MB"],
    [10 * MB - 1, "1MB-10MB"],
    [10 * MB, ">10MB"],
  ])("buckets %i bytes as %s", (bytes, bucket) => {
    const t = setup();
    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes });
    t.summary.flush("quit");
    expect(t.emit.mock.calls[0][0].sizeBucket).toBe(bucket);
  });

  it("buckets by the largest write seen", () => {
    const t = setup();
    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes: 2 * MB });
    t.summary.addWrite({ stringifyMs: 1, writeMs: 1, bytes: 10 });
    t.summary.flush("quit");
    expect(t.emit.mock.calls[0][0].sizeBucket).toBe("1MB-10MB");
  });

  it("emits nothing when there are no samples", () => {
    const t = setup();
    t.summary.flush("quit");
    expect(t.emit).not.toHaveBeenCalled();
  });

  it("ignores invalid samples", () => {
    const t = setup();
    t.summary.addSend(NaN);
    t.summary.addSend(-1);
    t.summary.addWrite({ stringifyMs: 1, writeMs: Infinity, bytes: 1 });
    t.summary.flush("quit");
    expect(t.emit).not.toHaveBeenCalled();
  });

  it("contains a throwing sink", () => {
    const t = setup(1);
    t.emit.mockImplementation(() => {
      throw new Error("sink");
    });
    expect(() => t.summary.addSend(1)).not.toThrow();
  });
});
