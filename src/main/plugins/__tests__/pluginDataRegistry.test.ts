// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Binding-level tests for the main-process pluginDataRegistry. The shared
// core is exhaustively tested in src/shared/plugins/__tests__/createDataKeyStore.test.ts.
// This file verifies only:
//   1. The binding constructs and round-trips expose → get → on → set → disposePlugin.
//   2. The dev-predicate wiring: NODE_ENV=test (set by the test runner) is in
//      the allowlist, so duplicate expose MUST throw.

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
  describe("in dev/test (NODE_ENV is development or test)", () => {
    // The test runner sets NODE_ENV=test, which is in the allowlist,
    // so the dev path (throw) is active by default.

    it("duplicate expose throws", () => {
      registry.expose("p", "k", 1);
      expect(() => registry.expose("p", "k", 2)).toThrow(
        /duplicate expose.*"k".*"p"/i
      );
    });
  });

  describe("with NODE_ENV unset (packaged Electron main process)", () => {
    // Regression: the original `!== "production"` check was TRUE when
    // NODE_ENV was undefined, causing a hard throw in shipped builds.
    // The allowlist fix makes this path fall through to the production
    // (no-throw) behaviour.
    const originalEnv = process.env.NODE_ENV;

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
    });

    it("does not throw and returns an inert handle", () => {
      process.env.NODE_ENV = undefined as unknown as string;
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const reg = createPluginDataRegistry();
      reg.expose("p", "k", "first");
      expect(() => reg.expose("p", "k", "second")).not.toThrow();
      expect(reg.get("p", "k").value).toBe("first");
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });
  });
});
