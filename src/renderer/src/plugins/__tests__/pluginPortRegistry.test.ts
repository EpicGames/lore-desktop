// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the per-plugin port registry's native slot lifecycle:
// reserve → setPluginPortLive → snapshot/getters → subscribePluginPort
// notification → clearPluginPort → re-reserve after clear.
//
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  __resetPluginPortRegistryForTests,
  clearPluginPort,
  getPluginPortSnapshot,
  reservePluginPortSlot,
  setPluginPortLive,
  setPluginPortUnavailable,
  subscribePluginPort,
} from "../pluginPortRegistry";

import type { PluginPort } from "@lore-vcs/desktop-plugins-sdk";

afterEach(() => {
  __resetPluginPortRegistryForTests();
});

function makeStubPort(): PluginPort {
  let disposed = false;
  return {
    postMessage: vi.fn(),
    onMessage: vi.fn(() => ({
      dispose: vi.fn(),
    })),
    dispose() {
      disposed = true;
    },
    get __disposed() {
      return disposed;
    },
  } as unknown as PluginPort;
}

describe("pluginPortRegistry — native slot lifecycle", () => {
  it("reservePluginPortSlot creates a pending slot", () => {
    reservePluginPortSlot("p1");
    const snap = getPluginPortSnapshot("p1");
    expect(snap).toEqual({ state: "pending", port: null });
  });

  it("reservePluginPortSlot is idempotent", () => {
    reservePluginPortSlot("p1");
    reservePluginPortSlot("p1");
    expect(getPluginPortSnapshot("p1")).toEqual({
      state: "pending",
      port: null,
    });
  });

  it("getPluginPortSnapshot returns null for unknown pluginId", () => {
    expect(getPluginPortSnapshot("unknown")).toBeNull();
  });

  it("setPluginPortLive transitions slot to live with the port", () => {
    reservePluginPortSlot("p1");
    const port = makeStubPort();
    setPluginPortLive("p1", port);
    const snap = getPluginPortSnapshot("p1");
    expect(snap).toEqual({ state: "live", port });
  });

  it("setPluginPortLive works without prior reservation (auto-creates slot)", () => {
    const port = makeStubPort();
    setPluginPortLive("p1", port);
    expect(getPluginPortSnapshot("p1")?.state).toBe("live");
  });

  it("setPluginPortUnavailable transitions pending slot to unavailable", () => {
    reservePluginPortSlot("p1");
    setPluginPortUnavailable("p1");
    const snap = getPluginPortSnapshot("p1");
    expect(snap).toEqual({ state: "unavailable", port: null });
  });

  it("setPluginPortUnavailable is a no-op if slot is already live", () => {
    const port = makeStubPort();
    setPluginPortLive("p1", port);
    setPluginPortUnavailable("p1");
    expect(getPluginPortSnapshot("p1")?.state).toBe("live");
  });

  it("subscribePluginPort fires synchronously with current snapshot on subscribe", () => {
    reservePluginPortSlot("p1");
    const listener = vi.fn();
    subscribePluginPort("p1", listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ state: "pending", port: null });
  });

  it("subscribePluginPort notifies on setPluginPortLive", () => {
    reservePluginPortSlot("p1");
    const listener = vi.fn();
    subscribePluginPort("p1", listener);
    listener.mockClear();

    const port = makeStubPort();
    setPluginPortLive("p1", port);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ state: "live", port });
  });

  it("subscribePluginPort notifies on setPluginPortUnavailable", () => {
    reservePluginPortSlot("p1");
    const listener = vi.fn();
    subscribePluginPort("p1", listener);
    listener.mockClear();

    setPluginPortUnavailable("p1");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ state: "unavailable", port: null });
  });

  it("subscribePluginPort returns an unsubscribe function that stops notifications", () => {
    reservePluginPortSlot("p1");
    const listener = vi.fn();
    const unsub = subscribePluginPort("p1", listener);
    listener.mockClear();

    unsub();
    setPluginPortLive("p1", makeStubPort());
    expect(listener).not.toHaveBeenCalled();
  });

  it("subscribePluginPort tolerates a listener that throws", () => {
    reservePluginPortSlot("p1");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const badListener = vi.fn(() => {
      throw new Error("boom");
    });
    // Should not throw during subscribe (synchronous initial call).
    expect(() => subscribePluginPort("p1", badListener)).not.toThrow();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("notify tolerates a listener that throws without breaking siblings", () => {
    reservePluginPortSlot("p1");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = vi.fn(() => {
      throw new Error("boom");
    });
    const good = vi.fn();
    subscribePluginPort("p1", bad);
    subscribePluginPort("p1", good);
    bad.mockClear();
    good.mockClear();

    setPluginPortLive("p1", makeStubPort());
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it("clearPluginPort disposes the wrapped port and removes the slot", () => {
    const port = makeStubPort();
    const disposeSpy = vi.spyOn(port, "dispose");
    setPluginPortLive("p1", port);

    clearPluginPort("p1");
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(getPluginPortSnapshot("p1")).toBeNull();
  });

  it("clearPluginPort is a no-op for unknown pluginId", () => {
    expect(() => clearPluginPort("unknown")).not.toThrow();
  });

  it("clearPluginPort tolerates a port whose dispose() throws", () => {
    const port = makeStubPort();
    vi.spyOn(port, "dispose").mockImplementation(() => {
      throw new Error("simulated dispose failure");
    });
    setPluginPortLive("p1", port);
    expect(() => clearPluginPort("p1")).not.toThrow();
    expect(getPluginPortSnapshot("p1")).toBeNull();
  });

  it("re-reserve after clear works (reload/RENDERER_READY re-drive path)", () => {
    const port1 = makeStubPort();
    setPluginPortLive("p1", port1);
    clearPluginPort("p1");
    expect(getPluginPortSnapshot("p1")).toBeNull();

    // Re-reserve and go live again.
    reservePluginPortSlot("p1");
    expect(getPluginPortSnapshot("p1")).toEqual({
      state: "pending",
      port: null,
    });

    const port2 = makeStubPort();
    setPluginPortLive("p1", port2);
    expect(getPluginPortSnapshot("p1")).toEqual({ state: "live", port: port2 });
  });

  it("re-reserve after clear delivers fresh snapshots to new subscribers", () => {
    setPluginPortLive("p1", makeStubPort());
    clearPluginPort("p1");

    reservePluginPortSlot("p1");
    const listener = vi.fn();
    subscribePluginPort("p1", listener);
    expect(listener).toHaveBeenCalledWith({ state: "pending", port: null });

    listener.mockClear();
    const port = makeStubPort();
    setPluginPortLive("p1", port);
    expect(listener).toHaveBeenCalledWith({ state: "live", port });
  });

  it("__resetPluginPortRegistryForTests clears all slots", () => {
    setPluginPortLive("p1", makeStubPort());
    setPluginPortLive("p2", makeStubPort());
    __resetPluginPortRegistryForTests();
    expect(getPluginPortSnapshot("p1")).toBeNull();
    expect(getPluginPortSnapshot("p2")).toBeNull();
  });
});

// Representative coverage for the null-prototype requirement that applies to
// every plugin-id-keyed record in the plugin system (AGENTS.md "Data
// Structures"). With a `{}` map `slots["toString"]` resolves through
// Object.prototype and the registry reports a slot that was never reserved,
// while `slots["__proto__"] = slot` mutates the prototype instead of adding a
// key.
describe("pluginPortRegistry — prototype-named plugin ids", () => {
  it.each(["__proto__", "toString", "constructor", "hasOwnProperty"])(
    "reports no slot for an unreserved %s id",
    (pluginId) => {
      expect(getPluginPortSnapshot(pluginId)).toBeNull();
    }
  );

  it.each(["__proto__", "toString"])(
    "stores and clears a %s slot without touching Object.prototype",
    (pluginId) => {
      const port = makeStubPort();
      setPluginPortLive(pluginId, port);

      expect(getPluginPortSnapshot(pluginId)).toEqual({
        state: "live",
        port,
      });
      // With a `{}` map, ensureSlot() finds the inherited member truthy and
      // writes the slot's fields onto it — leaking `state`/`port` onto every
      // object in the process.
      const bare = {} as Record<string, unknown>;
      expect(bare.state).toBeUndefined();
      expect(bare.port).toBeUndefined();

      // `delete slots[pluginId]` removes nothing when the hit came from the
      // prototype, so the slot would survive its own teardown.
      clearPluginPort(pluginId);
      expect(getPluginPortSnapshot(pluginId)).toBeNull();
    }
  );
});
