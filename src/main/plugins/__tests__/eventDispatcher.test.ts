// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { GrantDenied } from "@lore-vcs/desktop-plugins-sdk";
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

const { createEventDispatcher } = await import("../eventDispatcher");
const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

function buildGate(pluginId: string, access: readonly string[]) {
  return makeGate(
    { pluginId, grants: parseAccess(access) },
    { onDenial: () => {} }
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  electronLog.info.mockClear();
  electronLog.warn.mockClear();
  electronLog.error.mockClear();
  electronLog.debug.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("eventDispatcher", () => {
  describe("subscribe", () => {
    it("accepts a granted event and returns a Disposable", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      const gate = buildGate("@urc/a", ["events:repository.opened"]);
      const sub = d.subscribe("@urc/a", gate, "repository.opened", handler);
      expect(typeof sub.dispose).toBe("function");
    });

    it("throws GrantDenied when event type is not granted", () => {
      const d = createEventDispatcher();
      const gate = buildGate("@urc/a", ["events:repository.opened"]);
      expect(() =>
        d.subscribe("@urc/a", gate, "file.closed", () => {})
      ).toThrow(GrantDenied);
    });

    it("GrantDenied message names the missing grant", () => {
      const d = createEventDispatcher();
      const gate = buildGate("@urc/a", ["events:repository.opened"]);
      try {
        d.subscribe("@urc/a", gate, "file.closed", () => {});
      } catch (e) {
        expect((e as Error).message).toContain("file.closed");
      }
    });
  });

  describe("emit and batching", () => {
    it("delivers a single emit as a single-element array after the 16ms window", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      d.emit("file.opened", { path: "/a", name: "a" });
      expect(handler).not.toHaveBeenCalled();
      vi.advanceTimersByTime(16);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(Array.isArray(handler.mock.calls[0][0])).toBe(true);
      expect(handler.mock.calls[0][0]).toHaveLength(1);
      expect(handler.mock.calls[0][0][0]).toEqual({ path: "/a", name: "a" });
    });

    it("coalesces multiple emits of the same type within 16ms into one invocation", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      d.emit("file.opened", { path: "/a", name: "a" });
      vi.advanceTimersByTime(5);
      d.emit("file.opened", { path: "/b", name: "b" });
      vi.advanceTimersByTime(5);
      d.emit("file.opened", { path: "/c", name: "c" });
      vi.advanceTimersByTime(6);
      expect(handler).toHaveBeenCalledTimes(1);
      const payloads = handler.mock.calls[0][0];
      expect(payloads).toHaveLength(3);
      expect(payloads[0].path).toBe("/a");
      expect(payloads[1].path).toBe("/b");
      expect(payloads[2].path).toBe("/c");
    });

    it("does not cross-batch different event types", () => {
      const d = createEventDispatcher();
      const openHandler = vi.fn();
      const closeHandler = vi.fn();
      const gate = buildGate("@urc/a", [
        "events:file.opened",
        "events:file.closed",
      ]);
      d.subscribe("@urc/a", gate, "file.opened", openHandler);
      d.subscribe("@urc/a", gate, "file.closed", closeHandler);
      d.emit("file.opened", { path: "/a", name: "a" });
      d.emit("file.closed", { path: "/b" });
      vi.advanceTimersByTime(16);
      expect(openHandler).toHaveBeenCalledTimes(1);
      expect(openHandler.mock.calls[0][0]).toHaveLength(1);
      expect(closeHandler).toHaveBeenCalledTimes(1);
      expect(closeHandler.mock.calls[0][0]).toHaveLength(1);
    });

    it("does not deliver to plugins that didn't subscribe to the event type", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      // Emit a type the handler didn't subscribe to — should not be received.
      d.emit("file.closed", { path: "/x" });
      vi.advanceTimersByTime(16);
      expect(handler).not.toHaveBeenCalled();
    });

    it("per-subscriber batching: one slow subscriber doesn't block another", () => {
      const d = createEventDispatcher();
      const a = vi.fn();
      const b = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        a
      );
      d.subscribe(
        "@urc/b",
        buildGate("@urc/b", ["events:file.opened"]),
        "file.opened",
        b
      );
      d.emit("file.opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(a).toHaveBeenCalledTimes(1);
      expect(b).toHaveBeenCalledTimes(1);
    });
  });

  describe("handler error non-cascade", () => {
    it("a throwing handler does not prevent later subscribers from firing", () => {
      const d = createEventDispatcher();
      const a = vi.fn(() => {
        throw new Error("bad");
      });
      const b = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        a
      );
      d.subscribe(
        "@urc/b",
        buildGate("@urc/b", ["events:file.opened"]),
        "file.opened",
        b
      );
      d.emit("file.opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(a).toHaveBeenCalled();
      expect(b).toHaveBeenCalled();
      const errs = electronLog.error.mock.calls
        .map((c) => c.join(" "))
        .join("\n");
      expect(errs).toContain("@urc/a");
    });
  });

  describe("disposeAllForPlugin", () => {
    it("removes all subscriptions for a plugin; events after removal are not delivered", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      d.disposeAllForPlugin("@urc/a");
      d.emit("file.opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(handler).not.toHaveBeenCalled();
    });

    it("individual dispose() also stops delivery", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      const sub = d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      sub.dispose();
      d.emit("file.opened", { path: "/x", name: "x" });
      vi.advanceTimersByTime(16);
      expect(handler).not.toHaveBeenCalled();
    });

    it("clears pending batched payloads on disposeAllForPlugin (no late fire)", () => {
      const d = createEventDispatcher();
      const handler = vi.fn();
      d.subscribe(
        "@urc/a",
        buildGate("@urc/a", ["events:file.opened"]),
        "file.opened",
        handler
      );
      d.emit("file.opened", { path: "/x", name: "x" });
      d.disposeAllForPlugin("@urc/a");
      vi.advanceTimersByTime(16);
      expect(handler).not.toHaveBeenCalled();
    });
  });
});
