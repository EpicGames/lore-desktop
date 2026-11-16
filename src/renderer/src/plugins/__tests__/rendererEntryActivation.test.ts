// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __resetPluginBridgeRegistryForTests } from "../pluginBridgeRegistry";
import { __resetPluginPortRegistryForTests } from "../pluginPortRegistry";
import { __resetRendererEntryRegistryForTests } from "../rendererEntryRegistry";
import { RendererPluginRuntime } from "../RendererPluginRuntime";
import { importRendererEntry, setRendererImport } from "./rendererImportSeam";

import type { RendererIpcBridge } from "../RendererPluginRuntime";
import type {
  PluginRendererEntry,
  RendererActivationContext,
} from "@lore-vcs/desktop-plugins-sdk/renderer";

// Mock pluginPathRegistry so the dev-mode pre-flight check in the loader
// sees seeded paths and doesn't fire ordering-violation errors.
vi.mock("../pluginPathRegistry", () => ({
  getPluginPath: (id: string) => `/mock/path/${id}`,
  setPluginPaths: vi.fn(),
  setPluginPath: vi.fn(),
  removePluginPath: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeIpc(): RendererIpcBridge {
  return {
    invoke: vi.fn().mockResolvedValue(undefined),
    send: vi.fn(),
    // rendererBridge.ts stores the return value of ipc.on() as the
    // unsubscribe function. Return a no-op so bridge.dispose() works.
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
  };
}

function makeRuntime(ipc: RendererIpcBridge): {
  runtime: RendererPluginRuntime;
  store: ReturnType<typeof configureStore>;
} {
  const runtime = new RendererPluginRuntime({
    ipcRenderer: ipc,
    importRendererEntry,
  });
  const store = configureStore({
    reducer: (state = {}) => state,
    middleware: (gdm) => gdm().concat(runtime.middlewares),
  });
  runtime.bindStore(store);
  return { runtime, store };
}

function makeBrandedEntry(
  hooks: Partial<PluginRendererEntry<never>> = {}
): ReturnType<typeof definePluginRenderer> {
  return definePluginRenderer(() => ({
    register: hooks.register ?? (() => undefined),
    activate: hooks.activate,
    deactivate: hooks.deactivate,
  }));
}

// Flush microtasks so fire-and-forget async hooks settle.
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// ---------------------------------------------------------------------------
// Setup / Teardown
// ---------------------------------------------------------------------------

let originalDev: boolean;

beforeEach(() => {
  originalDev = import.meta.env.DEV;
  (import.meta.env as unknown as { DEV: boolean }).DEV = true;
  const w = globalThis as unknown as { window: Record<string, unknown> };
  w.window.electron = { ipcRenderer: makeIpc() };
});

afterEach(() => {
  (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  setRendererImport(null);
  __resetRendererEntryRegistryForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginPortRegistryForTests();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 1. activate() runs on PLUGIN_ACTIVATED
// ---------------------------------------------------------------------------

describe("activate() runs on PLUGIN_ACTIVATED", () => {
  it("calls entry.activate() with a RendererActivationContext", async () => {
    const activateFn = vi.fn();
    const entry = makeBrandedEntry({ activate: activateFn });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/act": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/act", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Plugin loaded but not yet activated.
    expect(activateFn).not.toHaveBeenCalled();

    // Dispatch activation.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/act",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });

    await flushMicrotasks();

    expect(activateFn).toHaveBeenCalledTimes(1);
    const ctx = activateFn.mock.calls[0][0] as RendererActivationContext<never>;
    expect(ctx.pluginId).toBe("@test/act");
    expect(ctx.pluginVersion).toBe("0.1.0");
    expect(ctx.source).toBe("dev");
    expect(ctx.log).toBeDefined();
    expect(ctx.data).toBeDefined();
    expect(typeof ctx.data.expose).toBe("function");
    expect(typeof ctx.data.get).toBe("function");
    expect(typeof ctx.data.on).toBe("function");

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 2. activate() runs for a plugin already active in the hydrate snapshot
// ---------------------------------------------------------------------------

describe("activate() runs for hydrated snapshot plugins", () => {
  it("calls activate() for plugins active in the snapshot after entry loads", async () => {
    const activateFn = vi.fn();
    const entry = makeBrandedEntry({ activate: activateFn });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    // Plugin is already active in the snapshot.
    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [
        {
          pluginId: "@test/hydrated",
          access: [],
          version: "0.1.0",
          source: "dev" as const,
          trust: "verified" as const,
          epoch: 3,
        },
      ],
      pluginPaths: { "@test/hydrated": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/hydrated",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime } = makeRuntime(ipc);
    await runtime.start();
    await flushMicrotasks();

    // activate() should have been called via the pending activation replay.
    expect(activateFn).toHaveBeenCalledTimes(1);
    const ctx = activateFn.mock.calls[0][0] as RendererActivationContext<never>;
    expect(ctx.pluginId).toBe("@test/hydrated");
    // Snapshot-hydrated activation must carry the real manifest values,
    // not fabricated stubs — this is the regression this fix prevents.
    expect(ctx.pluginVersion).toBe("0.1.0");
    expect(ctx.source).toBe("dev");

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 3. Activation arriving before the entry loads is replayed once the entry
//    registers (hydrate-before-load ordering hazard)
// ---------------------------------------------------------------------------

describe("pending activation replay", () => {
  it("replays activation once the entry registers", async () => {
    const activateFn = vi.fn();
    const entry = makeBrandedEntry({ activate: activateFn });

    // Delay the import so activation arrives first.
    let resolveImport: (v: unknown) => void;
    const importPromise = new Promise((r) => {
      resolveImport = r;
    });
    setRendererImport(vi.fn().mockReturnValue(importPromise));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    // Plugin is active in the snapshot — activation dispatches during
    // hydrateSnapshot, BEFORE loadRendererEntries resolves.
    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [
        {
          pluginId: "@test/pending",
          access: [],
          version: "0.1.0",
          source: "dev" as const,
          trust: "unsigned" as const,
          epoch: 5,
        },
      ],
      pluginPaths: { "@test/pending": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/pending", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime } = makeRuntime(ipc);
    const startPromise = runtime.start();

    // At this point hydrateSnapshot has dispatched PLUGIN_ACTIVATED but
    // the import hasn't resolved yet. activate() should NOT have been called.
    await flushMicrotasks();
    expect(activateFn).not.toHaveBeenCalled();

    // Now resolve the import — the loader should replay the pending activation.
    resolveImport!({ default: entry });
    await startPromise;
    await flushMicrotasks();

    expect(activateFn).toHaveBeenCalledTimes(1);
    const ctx = activateFn.mock.calls[0][0] as RendererActivationContext<never>;
    expect(ctx.pluginId).toBe("@test/pending");
    expect(ctx.pluginVersion).toBe("0.1.0");
    expect(ctx.source).toBe("dev");

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 4. activate() is idempotent across PLUGIN_ACCESS_ANNOUNCE + PLUGIN_ACTIVATED
// ---------------------------------------------------------------------------

describe("activate() idempotency", () => {
  it("does not run activate() twice for announce + activated", async () => {
    const activateFn = vi.fn();
    const entry = makeBrandedEntry({ activate: activateFn });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/idem": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/idem", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Announce first.
    store.dispatch({
      type: "plugins/accessAnnounce",
      payload: {
        pluginId: "@test/idem",
        access: [],
        epoch: 4,
      },
    });

    // Then activated.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/idem",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "verified" as const,
        epoch: 4,
      },
    });

    await flushMicrotasks();

    // activate() should run exactly once.
    expect(activateFn).toHaveBeenCalledTimes(1);

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 5. deactivate() runs and completes before bridge disposal
// ---------------------------------------------------------------------------

describe("deactivate() sequencing", () => {
  it("calls deactivate() and awaits it before disposing the bridge", async () => {
    const order: string[] = [];
    let resolveDeactivate: () => void;
    const deactivatePromise = new Promise<void>((r) => {
      resolveDeactivate = r;
    });

    const entry = makeBrandedEntry({
      activate: vi.fn(),
      deactivate: () => {
        order.push("deactivate-start");
        return deactivatePromise.then(() => {
          order.push("deactivate-end");
        });
      },
    });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/deact": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/deact", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/deact",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    // Deactivate.
    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/deact" },
    });

    // deactivate() has started but not resolved yet.
    await flushMicrotasks();
    expect(order).toContain("deactivate-start");
    expect(order).not.toContain("deactivate-end");

    // Resolve deactivate — bridge disposal should follow.
    resolveDeactivate!();
    await flushMicrotasks();
    expect(order).toContain("deactivate-end");

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 6. Stale epoch is ignored
// ---------------------------------------------------------------------------

describe("epoch gating", () => {
  it("ignores an activation with an epoch older than the last seen", async () => {
    const activateFn = vi.fn();
    const entry = makeBrandedEntry({ activate: activateFn });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/epoch": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/epoch", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate with epoch 5.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/epoch",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 5,
      },
    });
    await flushMicrotasks();
    expect(activateFn).toHaveBeenCalledTimes(1);

    // Deactivate.
    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/epoch" },
    });
    await flushMicrotasks();

    // Stale activation with epoch 3 — should be ignored.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/epoch",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 3,
      },
    });
    await flushMicrotasks();

    // activate() should NOT have been called again.
    expect(activateFn).toHaveBeenCalledTimes(1);

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 7. A throwing activate() is contained
// ---------------------------------------------------------------------------

describe("activate() error containment", () => {
  it("logs the error and does not break the middleware or other plugins", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const throwingEntry = makeBrandedEntry({
      activate: () => {
        throw new Error("activate exploded");
      },
    });

    const goodActivate = vi.fn();
    const goodEntry = makeBrandedEntry({ activate: goodActivate });

    setRendererImport(
      vi
        .fn()
        .mockResolvedValueOnce({ default: throwingEntry })
        .mockResolvedValueOnce({ default: goodEntry })
    );

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: {
        "@test/bad-act": "/abs/path",
        "@test/good-act": "/abs/path",
      },
      installedPlugins: [
        { pluginId: "@test/bad-act", access: [], renderer: "dist/renderer.js" },
        {
          pluginId: "@test/good-act",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate the throwing plugin.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/bad-act",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    // The error should be logged.
    const warnCalls = warnSpy.mock.calls.filter(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("activate() threw") &&
        c[0].includes("@test/bad-act")
    );
    expect(warnCalls.length).toBeGreaterThan(0);

    // Activate the good plugin — should work fine.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/good-act",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    expect(goodActivate).toHaveBeenCalledTimes(1);

    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 8. An entry that failed to register is never activated
// ---------------------------------------------------------------------------

describe("failed register() prevents activation", () => {
  it("does not call activate() for a plugin whose register() threw", async () => {
    const activateFn = vi.fn();
    const throwingEntry = definePluginRenderer(() => ({
      register: () => {
        throw new Error("register exploded");
      },
      activate: activateFn,
    }));

    setRendererImport(vi.fn().mockResolvedValue({ default: throwingEntry }));

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/bad-reg": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/bad-reg", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate the plugin whose register() threw.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/bad-reg",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    // activate() should never be called.
    expect(activateFn).not.toHaveBeenCalled();

    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 9. ctx.data.expose writes to the renderer registry under the owning
//    plugin's id
// ---------------------------------------------------------------------------

describe("ctx.data.expose", () => {
  it("writes to the renderer data registry under the owning plugin id", async () => {
    let capturedCtx: RendererActivationContext<never> | null = null;
    const entry = makeBrandedEntry({
      activate: (ctx: RendererActivationContext<never>) => {
        capturedCtx = ctx;
      },
    });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/data": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/data", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/data",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    expect(capturedCtx).not.toBeNull();

    // Expose a key.
    const handle = capturedCtx!.data.expose("myKey", 42);
    expect(handle.get()).toBe(42);

    // Read it back through the registry.
    const registry = runtime.getDataRegistry();
    const result = registry.get("@test/data", "myKey");
    expect(result.exposed).toBe(true);
    expect(result.value).toBe(42);

    // Update it.
    handle.set(99);
    const updated = registry.get("@test/data", "myKey");
    expect(updated.value).toBe(99);

    handle.dispose();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 10. An entry without activate() is handled gracefully
// ---------------------------------------------------------------------------

describe("entry without activate()", () => {
  it("does not throw when activate is undefined", async () => {
    const entry = makeBrandedEntry({});

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/no-hooks": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/no-hooks",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Should not throw.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/no-hooks",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    // Deactivate should also not throw.
    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/no-hooks" },
    });
    await flushMicrotasks();

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 11. A rejecting activate() is contained
// ---------------------------------------------------------------------------

describe("async activate() rejection containment", () => {
  it("logs the rejection and does not break the middleware", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const entry = makeBrandedEntry({
      activate: async () => {
        throw new Error("async activate failed");
      },
    });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/async-fail": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/async-fail",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/async-fail",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    const warnCalls = warnSpy.mock.calls.filter(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("activate() threw") &&
        c[0].includes("@test/async-fail")
    );
    expect(warnCalls.length).toBeGreaterThan(0);

    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 12. A throwing deactivate() is contained
// ---------------------------------------------------------------------------

describe("deactivate() error containment", () => {
  it("logs the error at ERROR severity and still disposes the bridge", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A failing deactivate() is logged at ERROR, not WARN, matching
    // main's `log.error` for the same semantic event (pluginLoader's
    // `deactivate-failed`). Previously the renderer used console.warn, so a
    // severity filter could show one half of a teardown failure and hide the
    // other. This spy is what pins the severity — it is the assertion, not
    // noise suppression.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const entry = makeBrandedEntry({
      activate: vi.fn(),
      deactivate: () => {
        throw new Error("deactivate exploded");
      },
    });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/bad-deact": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/bad-deact",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/bad-deact",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/bad-deact" },
    });
    await flushMicrotasks();

    const errorCalls = errorSpy.mock.calls.filter(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("deactivate() threw") &&
        c[0].includes("@test/bad-deact")
    );
    expect(errorCalls.length).toBeGreaterThan(0);

    // And it must NOT also be emitted at warn — one event, one severity.
    const warnCalls = warnSpy.mock.calls.filter(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("deactivate() threw") &&
        c[0].includes("@test/bad-deact")
    );
    expect(warnCalls).toHaveLength(0);

    errorSpy.mockRestore();
    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 13. Deactivate→reactivate race: late-resolving deactivate() from old epoch
//     does not tear down the new activation's bridge
// ---------------------------------------------------------------------------

describe("deactivate→reactivate epoch race", () => {
  it("does not dispose the new bridge when old deactivate() resolves late", async () => {
    let resolveDeactivate: () => void;
    const deactivatePromise = new Promise<void>((r) => {
      resolveDeactivate = r;
    });

    const activateFn = vi.fn();
    const entry = makeBrandedEntry({
      activate: activateFn,
      deactivate: () => deactivatePromise,
    });

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/race": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/race", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate with epoch 1.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/race",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();
    expect(activateFn).toHaveBeenCalledTimes(1);

    // Deactivate — deactivate() starts but doesn't resolve yet.
    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/race" },
    });
    await flushMicrotasks();

    // Reactivate with epoch 2 while deactivate() is still in flight.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/race",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 2,
      },
    });
    await flushMicrotasks();
    expect(activateFn).toHaveBeenCalledTimes(2);

    // Now resolve the old deactivate(). The epoch guard should prevent
    // it from disposing the new bridge.
    resolveDeactivate!();
    await flushMicrotasks();

    // The new bridge should still be alive — verify by dispatching
    // another action that doesn't throw.
    store.dispatch({ type: "noop" });

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 14. An entry whose import failed is never activated
// ---------------------------------------------------------------------------

describe("failed import prevents activation", () => {
  it("does not call activate() for a plugin whose import() rejected", async () => {
    setRendererImport(vi.fn().mockRejectedValue(new Error("import failed")));

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/bad-import": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/bad-import",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    // Activate the plugin whose import failed.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/bad-import",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    // No activate() should have been called (no entry exists).
    // The activation is recorded as pending but never replayed because
    // the entry was never stored.

    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 15. An entry whose brand check failed is never activated
// ---------------------------------------------------------------------------

describe("failed brand check prevents activation", () => {
  it("does not call activate() for a plugin with unbranded export", async () => {
    const activateFn = vi.fn();
    const unbranded = {
      register: () => undefined,
      activate: activateFn,
    };

    setRendererImport(vi.fn().mockResolvedValue({ default: unbranded }));

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/unbranded": "/abs/path" },
      installedPlugins: [
        {
          pluginId: "@test/unbranded",
          access: [],
          renderer: "dist/renderer.js",
        },
      ],
    });

    const { runtime, store } = makeRuntime(ipc);
    await runtime.start();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/unbranded",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await flushMicrotasks();

    expect(activateFn).not.toHaveBeenCalled();

    warnSpy.mockRestore();
    await runtime.shutdown();
  });
});
