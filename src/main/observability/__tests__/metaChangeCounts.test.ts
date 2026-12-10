// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createMetaChangeCounts } from "../metaChangeCounts";

import type { MetaChangeOutcome } from "../recordIPC";

function setup() {
  const emit = vi.fn();
  const counts = createMetaChangeCounts({
    emit,
    nowIso: () => "2026-11-26T00:00:00.000Z",
  });
  return { counts, emit };
}

describe(".lore-change counts", () => {
  it("emits one record with each outcome counted", () => {
    const t = setup();
    t.counts.add("received");
    t.counts.add("received");
    t.counts.add("droppedOwnWrite");
    t.counts.add("droppedInFlight");
    t.counts.add("droppedInFlight");
    t.counts.add("droppedInFlight");
    t.counts.flush();

    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit).toHaveBeenCalledWith({
      kind: "metaChangeCounts",
      schemaVersion: 1,
      timestamp: "2026-11-26T00:00:00.000Z",
      received: 2,
      droppedOwnWrite: 1,
      droppedInFlight: 3,
    });
  });

  it("emits zeros for a session without changes", () => {
    const t = setup();
    t.counts.flush();
    expect(t.emit.mock.calls[0][0]).toMatchObject({
      received: 0,
      droppedOwnWrite: 0,
      droppedInFlight: 0,
    });
  });

  it("emits once per session", () => {
    const t = setup();
    t.counts.flush();
    t.counts.add("received");
    t.counts.flush();
    expect(t.emit).toHaveBeenCalledTimes(1);
  });

  it("ignores an unknown outcome", () => {
    const t = setup();
    t.counts.add("toString" as MetaChangeOutcome);
    t.counts.flush();
    expect(t.emit.mock.calls[0][0]).not.toHaveProperty("toString", 1);
  });

  it("contains a throwing sink", () => {
    const t = setup();
    t.emit.mockImplementation(() => {
      throw new Error("sink");
    });
    expect(() => t.counts.flush()).not.toThrow();
  });
});
