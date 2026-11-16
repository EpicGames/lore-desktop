// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const { logDenial } = await import("../denialLogger");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  electronLog.info.mockClear();
  electronLog.warn.mockClear();
  electronLog.error.mockClear();
  electronLog.debug.mockClear();
});

afterEach(() => vi.clearAllMocks());

describe("logDenial", () => {
  it("emits a warn-level line containing plugin id, category, target, reason", () => {
    logDenial(
      "@urc/a",
      "access",
      "@urc/b.bar",
      "missing grant call:@urc/b.bar"
    );
    expect(electronLog.warn).toHaveBeenCalledTimes(1);
    const line = electronLog.warn.mock.calls[0].join(" ");
    expect(line).toContain("@urc/a");
    expect(line).toContain("access");
    expect(line).toContain("@urc/b.bar");
    expect(line).toContain("missing grant call:@urc/b.bar");
  });

  it("uses the literal category string (namespace|access|events)", () => {
    logDenial(
      "@urc/a",
      "namespace",
      "@urc/b.sneak",
      "prefix does not match pluginId"
    );
    logDenial("@urc/a", "events", "file:closed", "event type not granted");
    const lines = electronLog.warn.mock.calls.map((c) => c.join(" "));
    expect(lines[0]).toContain("namespace");
    expect(lines[1]).toContain("events");
  });

  it("does not log at info/error/debug level", () => {
    logDenial("@urc/a", "access", "@urc/b.bar", "x");
    expect(electronLog.info).not.toHaveBeenCalled();
    expect(electronLog.error).not.toHaveBeenCalled();
    expect(electronLog.debug).not.toHaveBeenCalled();
  });
});
