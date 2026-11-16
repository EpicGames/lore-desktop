// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Binding-level tests for the renderer-process pluginDataRegistry. The shared
// core is exhaustively tested in src/shared/plugins/__tests__/createDataKeyStore.test.ts.
// This file verifies only:
//   1. The binding constructs and round-trips expose → get → on → set → disposePlugin.
//   2. The dev-predicate wiring: import.meta.env.DEV is true under vitest,
//      so duplicate expose MUST throw.
//   3. The renderer now has the end signal (onEnd) — regression lock.
//      Without this test, nothing stops the renderer from
//      silently losing the behaviour again.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPluginDataRegistry } from "../pluginDataRegistry";

import type { PluginDataRegistry } from "../pluginDataRegistry";

// Flush microtask queue so queueMicrotask-coalesced callbacks execute.
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

let registry: PluginDataRegistry;

beforeEach(() => {
  registry = createPluginDataRegistry();
});

// ---------------------------------------------------------------------------
// Smoke: binding round-trip
// ---------------------------------------------------------------------------

describe("binding round-trip", () => {
  it("expose → get → on → set → disposePlugin", async () => {
    const handle = registry.expose("p", "k", "initial");

    const result = registry.get("p", "k");
    expect(result.exposed).toBe(true);
    expect(result.value).toBe("initial");

    const cb = vi.fn();
    registry.on("p", "k", cb);
    expect(cb).toHaveBeenCalledWith("initial");
    cb.mockClear();

    handle.set("updated");
    await flushMicrotasks();
    expect(cb).toHaveBeenCalledWith("updated");

    registry.disposePlugin("p");
    expect(registry.get("p", "k").exposed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Dev-predicate wiring
// ---------------------------------------------------------------------------

describe("dev-predicate wiring", () => {
  describe("in dev (import.meta.env.DEV = true)", () => {
    // Vitest sets import.meta.env.DEV = true by default, so the dev
    // path (throw) is active without any setup.

    it("duplicate expose throws", () => {
      registry.expose("p", "k", 1);
      expect(() => registry.expose("p", "k", 2)).toThrow(
        /duplicate expose.*"k".*"p"/i
      );
    });
  });

  describe("in production (import.meta.env.DEV = false)", () => {
    let originalDev: boolean;

    beforeEach(() => {
      originalDev = import.meta.env.DEV;
      (import.meta.env as unknown as { DEV: boolean }).DEV = false;
    });

    afterEach(() => {
      (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
    });

    it("does not throw and returns an inert handle", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const prodRegistry = createPluginDataRegistry();
      prodRegistry.expose("p", "k", "first");
      expect(() => prodRegistry.expose("p", "k", "second")).not.toThrow();
      expect(prodRegistry.get("p", "k").value).toBe("first");
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });
  });
});

// ---------------------------------------------------------------------------
// End signal (regression lock)
// ---------------------------------------------------------------------------

describe("end signal (onEnd)", () => {
  it("on(...).onEnd(handler) fires with the reason string when disposePlugin runs", () => {
    registry.expose("p", "k", "val");
    const endHandler = vi.fn();
    const sub = registry.on("p", "k", vi.fn());
    sub.onEnd(endHandler);

    registry.disposePlugin("p");

    expect(endHandler).toHaveBeenCalledTimes(1);
    expect(endHandler).toHaveBeenCalledWith(
      expect.stringContaining("plugin deactivated")
    );
  });

  it("on(...).onEnd(handler) fires when handle.dispose() is called", () => {
    const handle = registry.expose("p", "k", "val");
    const endHandler = vi.fn();
    const sub = registry.on("p", "k", vi.fn());
    sub.onEnd(endHandler);

    handle.dispose();

    expect(endHandler).toHaveBeenCalledTimes(1);
    expect(endHandler).toHaveBeenCalledWith(
      expect.stringContaining("plugin deactivated")
    );
  });

  it("disposing the onEnd registration prevents the handler from firing", () => {
    const handle = registry.expose("p", "k", "val");
    const endHandler = vi.fn();
    const sub = registry.on("p", "k", vi.fn());
    const endDisposable = sub.onEnd(endHandler);

    endDisposable.dispose();
    handle.dispose();

    expect(endHandler).not.toHaveBeenCalled();
  });
});
