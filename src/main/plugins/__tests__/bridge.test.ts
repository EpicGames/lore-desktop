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

const { createBridge } = await import("../bridge");
const { createEventDispatcher } = await import("../eventDispatcher");
const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

function makeBridge(overrides?: {
  pluginId?: string;
  access?: readonly string[];
}) {
  const pluginId = overrides?.pluginId ?? "@urc/hello";
  const access = overrides?.access ?? [];
  const gate = makeGate(
    { pluginId, grants: parseAccess(access) },
    { onDenial: () => {} }
  );
  const dispatcher = createEventDispatcher();
  const bridge = createBridge({
    pluginId,
    getGate: () => gate,
    dispatcher,
  });
  return {
    dispatcher,
    bridge,
    gate,
  };
}

beforeEach(() => {
  electronLog.info.mockClear();
  electronLog.warn.mockClear();
  electronLog.error.mockClear();
  electronLog.debug.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("createBridge (log)", () => {
  it("forwards log messages with the plugin id prefix", () => {
    const { bridge } = makeBridge();
    bridge.log("info", ["hello world"]);
    expect(electronLog.info).toHaveBeenCalledWith(
      "[@urc/hello]",
      "hello world"
    );
  });

  it("routes each level to the matching electron-log method", () => {
    const { bridge } = makeBridge();
    bridge.log("info", ["a"]);
    bridge.log("warn", ["b"]);
    bridge.log("error", ["c"]);
    bridge.log("debug", ["d"]);
    expect(electronLog.info).toHaveBeenCalledWith("[@urc/hello]", "a");
    expect(electronLog.warn).toHaveBeenCalledWith("[@urc/hello]", "b");
    expect(electronLog.error).toHaveBeenCalledWith("[@urc/hello]", "c");
    expect(electronLog.debug).toHaveBeenCalledWith("[@urc/hello]", "d");
  });

  it("throws on log after dispose", () => {
    const { bridge } = makeBridge();
    bridge.dispose();
    expect(() => bridge.log("info", ["late"])).toThrowError(
      /bridge has been disposed/
    );
  });

  it("strips ANSI control sequences from args (log injection defense)", () => {
    const { bridge } = makeBridge({ pluginId: "@urc/evil" });
    bridge.log("info", ["\x1b[31mred\x1b[0m fake"]);
    expect(electronLog.info).toHaveBeenCalledWith("[@urc/evil]", "red fake");
  });

  it("replaces newlines in args so plugins can't forge another plugin's prefix", () => {
    const { bridge } = makeBridge({ pluginId: "@urc/evil" });
    bridge.log("info", ["legit\n[@trusted] forged"]);
    expect(electronLog.info).toHaveBeenCalledWith(
      "[@urc/evil]",
      "legit [@trusted] forged"
    );
  });

  it("handles Error objects by logging their stack", () => {
    const { bridge } = makeBridge();
    const err = new Error("boom");
    bridge.log("error", [err]);
    const call = electronLog.error.mock.calls[0];
    expect(call[0]).toBe("[@urc/hello]");
    expect(String(call[1])).toContain("boom");
  });
});

describe("createBridge (events)", () => {
  it("events.on forwards to dispatcher with gate-granted events", () => {
    vi.useFakeTimers();
    try {
      const { dispatcher, bridge } = makeBridge({
        access: ["events:file:opened"],
      });
      const handler = vi.fn();
      const d = bridge.events.on("file:opened", handler);
      expect(typeof d.dispose).toBe("function");
      dispatcher.emit("file:opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(handler).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("events.on throws GrantDenied when event type is not granted", () => {
    const { bridge } = makeBridge({ access: ["events:file:opened"] });
    expect(() => bridge.events.on("file:closed", () => {})).toThrow(
      /GrantDenied|denied/
    );
  });

  it("throws on events.on after dispose", () => {
    const { bridge } = makeBridge({ access: ["events:file:opened"] });
    bridge.dispose();
    expect(() => bridge.events.on("file:opened", () => {})).toThrowError(
      /bridge has been disposed/
    );
  });
});

describe("createBridge (lazy gate accessor)", () => {
  it("log works when getGate returns null (Phase A — no gate yet)", () => {
    const dispatcher = createEventDispatcher();
    const bridge = createBridge({
      pluginId: "@urc/early",
      getGate: () => null,
      dispatcher,
    });
    // Logging must work during module scope (Phase A) before activation.
    bridge.log("info", ["module loaded"]);
    expect(electronLog.info).toHaveBeenCalledWith(
      "[@urc/early]",
      "module loaded"
    );
  });

  it("events.on throws a clear not-active error when getGate returns null", () => {
    const dispatcher = createEventDispatcher();
    const bridge = createBridge({
      pluginId: "@urc/early",
      getGate: () => null,
      dispatcher,
    });
    expect(() => bridge.events.on("file:opened", () => {})).toThrow(
      /plugin is not active.*events\.on requires an active plugin.*after the plugin is disabled or unloaded/
    );
  });

  it("events.on succeeds once getGate starts returning a real gate", () => {
    vi.useFakeTimers();
    try {
      const pluginId = "@urc/deferred";
      let gate: ReturnType<typeof makeGate> | null = null;
      const dispatcher = createEventDispatcher();
      const bridge = createBridge({
        pluginId,
        getGate: () => gate,
        dispatcher,
      });

      // Before activation: gate is null
      expect(() => bridge.events.on("file:opened", () => {})).toThrow(
        /plugin is not active/
      );

      // Simulate Phase B: mint the gate
      gate = makeGate(
        { pluginId, grants: parseAccess(["events:file:opened"]) },
        { onDenial: () => {} }
      );

      // Now it works
      const handler = vi.fn();
      bridge.events.on("file:opened", handler);
      dispatcher.emit("file:opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(handler).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
