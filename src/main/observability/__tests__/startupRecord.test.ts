// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createStartupRecorder } from "../startupRecord";

function setup(start = 1_000) {
  let clock = start;
  const emit = vi.fn();
  const recorder = createStartupRecorder({
    emit,
    now: () => clock,
    nowIso: () => "2026-11-26T00:00:00.000Z",
  });
  recorder.markProcessStart(start);
  return {
    recorder,
    emit,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("startup recorder", () => {
  it("emits one record with every mark when the app becomes usable", () => {
    const t = setup();
    t.advance(100);
    t.recorder.markAppReady();
    t.advance(50);
    t.recorder.markWindowShown();
    t.advance(200);
    t.recorder.markFirstUsable("1", 1_340, "tree");

    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit).toHaveBeenCalledWith({
      kind: "startup",
      schemaVersion: 1,
      timestamp: "2026-11-26T00:00:00.000Z",
      marks: {
        processStart: 1_000,
        appReady: 1_100,
        windowShown: 1_150,
        firstUsable: 1_340,
      },
      firstUsableScreen: "tree",
    });
  });

  it("accepts firstUsable only once per process", () => {
    const t = setup();
    t.advance(10);
    t.recorder.markFirstUsable("1", 1_005, "repositoryList");
    t.recorder.markFirstUsable("2", 1_008, "tree");
    t.recorder.flush();

    expect(t.emit).toHaveBeenCalledTimes(1);
    expect(t.emit.mock.calls[0][0].firstUsableScreen).toBe("repositoryList");
  });

  it.each([
    ["before process start", 0, 1_000],
    ["in the future", 1e12, 1_500],
  ])("clamps a firstUsable mark %s", (_label, at, expected) => {
    const t = setup();
    t.advance(500);
    t.recorder.markFirstUsable("1", at, "tree");
    expect(t.emit.mock.calls[0][0].marks.firstUsable).toBe(expected);
  });

  it("ignores a non-finite firstUsable mark", () => {
    const t = setup();
    t.recorder.markFirstUsable("1", NaN, "tree");
    expect(t.emit).not.toHaveBeenCalled();
  });

  it("emits whatever marks it has at flush when the app never became usable", () => {
    const t = setup();
    t.advance(5);
    t.recorder.markAppReady();
    t.recorder.flush();
    t.recorder.flush();

    expect(t.emit).toHaveBeenCalledTimes(1);
    const record = t.emit.mock.calls[0][0];
    expect(record.marks).toEqual({ processStart: 1_000, appReady: 1_005 });
    expect(record).not.toHaveProperty("firstUsableScreen");
  });

  it("ignores marks after the record was emitted", () => {
    const t = setup();
    t.recorder.flush();
    t.recorder.markWindowShown();
    t.recorder.markFirstUsable("1", 1_000, "tree");
    expect(t.emit).toHaveBeenCalledTimes(1);
  });

  it("keeps the first of repeated marks", () => {
    const t = setup();
    t.recorder.markProcessStart(5);
    t.advance(1);
    t.recorder.markWindowShown();
    t.advance(1);
    t.recorder.markWindowShown();
    t.recorder.flush();
    expect(t.emit.mock.calls[0][0].marks).toEqual({
      processStart: 1_000,
      windowShown: 1_001,
    });
  });

  it("emits nothing without a process start", () => {
    const emit = vi.fn();
    const recorder = createStartupRecorder({
      emit,
      now: () => 1,
      nowIso: () => "",
    });
    recorder.markFirstUsable("1", 1, "tree");
    recorder.flush();
    expect(emit).not.toHaveBeenCalled();
  });

  it("contains a throwing sink", () => {
    const t = setup();
    t.emit.mockImplementation(() => {
      throw new Error("sink");
    });
    expect(() => t.recorder.flush()).not.toThrow();
  });
});
