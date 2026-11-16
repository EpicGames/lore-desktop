// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  storeEntry,
  __resetRendererEntryRegistryForTests,
} from "../rendererEntryRegistry";
import { RendererPluginRuntime } from "../RendererPluginRuntime";

import type { RendererIpcBridge } from "../RendererPluginRuntime";
import type { RendererActivationContext } from "@lore-vcs/desktop-plugins-sdk/renderer";

function makeIpc(): RendererIpcBridge {
  return {
    invoke: vi.fn().mockResolvedValue(undefined),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
}

describe("RendererPluginRuntime (scaffold)", () => {
  it("instantiates and exposes typed middlewares", () => {
    const runtime = new RendererPluginRuntime({ ipcRenderer: makeIpc() });
    expect(runtime).toBeInstanceOf(RendererPluginRuntime);
    expect(runtime.middlewares).toHaveLength(3);
    expect(runtime.store).toBeNull();
    expect(runtime.isStarted()).toBe(false);
  });

  it("middlewares spread into configureStore without throwing", () => {
    const runtime = new RendererPluginRuntime({ ipcRenderer: makeIpc() });
    const store = configureStore({
      reducer: (state = { x: 0 }) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    expect(store.getState()).toEqual({ x: 0 });
    store.dispatch({ type: "noop" });
  });

  it("bindStore captures the store; start requires bindStore first", async () => {
    const runtime = new RendererPluginRuntime({ ipcRenderer: makeIpc() });
    await expect(runtime.start()).rejects.toThrow(/bindStore/);

    const store = configureStore({ reducer: () => ({}) });
    runtime.bindStore(store);
    expect(runtime.store).toBe(store);

    // start() now installs IPC listeners + handlers + snapshot — should
    // complete cleanly against the no-op IPC mock (invoke resolves
    // undefined so hydrateSnapshot exits early).
    await runtime.start();
    expect(runtime.isStarted()).toBe(true);
  });

  it("shutdown is a no-op before start", async () => {
    const runtime = new RendererPluginRuntime({ ipcRenderer: makeIpc() });
    await expect(runtime.shutdown()).resolves.toBeUndefined();
  });

  it("PLUGIN_ACTIVATED_ACK sent after PLUGIN_ACTIVATED processing with epoch", async () => {
    const ipc = makeIpc();
    // createRendererBridge reads window.electron.ipcRenderer internally.
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };
    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Dispatch a PLUGIN_ACTIVATED action through the middleware.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/ack-plugin",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 7,
      },
    });

    // The middleware should have sent the ack with the epoch echoed.
    expect(ipc.send).toHaveBeenCalledWith("plugin:activated:ack", {
      pluginId: "@test/ack-plugin",
      epoch: 7,
    });

    await runtime.shutdown();
  });

  it("PLUGIN_ACTIVATED_ACK sent for each plugin during hydrateSnapshot with epoch", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };
    // hydrateSnapshot invokes PLUGIN_GET_INITIAL_STATE and dispatches
    // PLUGIN_ACTIVATED_ACTION for each active plugin in the snapshot.
    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [
        {
          pluginId: "@test/snap-a",
          access: [],
          version: "0.1.0",
          source: "dev" as const,
          trust: "unsigned",
          epoch: 2,
        },
        {
          pluginId: "@test/snap-b",
          access: ["data:foo"],
          version: "0.2.0",
          source: "bundled" as const,
          trust: "verified",
          epoch: 5,
        },
      ],
      pluginPaths: {},
    });

    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Both plugins should have received acks with epochs echoed.
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => c[0] === "plugin:activated:ack"
    );
    expect(ackCalls).toHaveLength(2);
    expect(ackCalls[0][1]).toEqual({ pluginId: "@test/snap-a", epoch: 2 });
    expect(ackCalls[1][1]).toEqual({ pluginId: "@test/snap-b", epoch: 5 });

    await runtime.shutdown();
  });

  it("PLUGIN_ACCESS_ANNOUNCE builds gate and sends ack with epoch without building bridge", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };
    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Dispatch the announce action (simulating the IPC listener).
    store.dispatch({
      type: "plugins/accessAnnounce",
      payload: {
        pluginId: "@test/announce-plugin",
        access: ["data:some.label"],
        epoch: 3,
      },
    });

    // Ack should have been sent with epoch echoed.
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => c[0] === "plugin:activated:ack"
    );
    expect(ackCalls).toHaveLength(1);
    expect(ackCalls[0][1]).toEqual({
      pluginId: "@test/announce-plugin",
      epoch: 3,
    });

    // No port request should have been made (that's ACTIVATED-only).
    const portCalls = (
      ipc.invoke as ReturnType<typeof vi.fn>
    ).mock.calls.filter((c: unknown[]) => c[0] === "plugin:request-port");
    expect(portCalls).toHaveLength(0);

    await runtime.shutdown();
  });

  it("PLUGIN_DEACTIVATED drops gate built by PLUGIN_ACCESS_ANNOUNCE", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };
    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Build gate via announce.
    store.dispatch({
      type: "plugins/accessAnnounce",
      payload: {
        pluginId: "@test/cleanup-plugin",
        access: ["data:some.label"],
        epoch: 1,
      },
    });

    // Verify ack was sent (gate was built).
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) =>
        c[0] === "plugin:activated:ack" &&
        (c[1] as { pluginId: string }).pluginId === "@test/cleanup-plugin"
    );
    expect(ackCalls).toHaveLength(1);

    // Now simulate load failure cleanup via PLUGIN_DEACTIVATED.
    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: "@test/cleanup-plugin" },
    });

    // Dispatching another announce + activated for the same plugin should
    // work (gate was cleaned up, no stale state).
    (ipc.send as ReturnType<typeof vi.fn>).mockClear();
    store.dispatch({
      type: "plugins/accessAnnounce",
      payload: {
        pluginId: "@test/cleanup-plugin",
        access: ["data:some.label"],
        epoch: 2,
      },
    });
    const reAckCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) =>
        c[0] === "plugin:activated:ack" &&
        (c[1] as { pluginId: string }).pluginId === "@test/cleanup-plugin"
    );
    expect(reAckCalls).toHaveLength(1);

    await runtime.shutdown();
  });

  it("PLUGIN_ACTIVATED after PLUGIN_ACCESS_ANNOUNCE is idempotent for gate + ack", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };
    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Announce first.
    store.dispatch({
      type: "plugins/accessAnnounce",
      payload: {
        pluginId: "@test/idempotent",
        access: ["data:some.label"],
        epoch: 4,
      },
    });

    // Then activated.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/idempotent",
        access: ["data:some.label"],
        version: "0.1.0",
        source: "dev" as const,
        trust: "verified" as const,
        epoch: 4,
      },
    });

    // Two acks total (one from announce, one from activated), both with epoch.
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) =>
        c[0] === "plugin:activated:ack" &&
        (c[1] as { pluginId: string }).pluginId === "@test/idempotent"
    );
    expect(ackCalls).toHaveLength(2);
    expect(ackCalls[0][1]).toEqual({ pluginId: "@test/idempotent", epoch: 4 });
    expect(ackCalls[1][1]).toEqual({ pluginId: "@test/idempotent", epoch: 4 });

    await runtime.shutdown();
  });

  it("start() initialises StoreLabelRegistry so getStoreLabelRegistry does not throw", async () => {
    // Fresh module instances so the singleton starts uninitialised.
    vi.resetModules();

    const { RendererPluginRuntime: FreshRuntime } =
      await import("../RendererPluginRuntime");
    const { getStoreLabelRegistry: freshGet } =
      await import("../storeFacadeSingleton");

    const ipc: RendererIpcBridge = {
      invoke: vi.fn().mockResolvedValue(undefined),
      send: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
    };
    const runtime = new FreshRuntime({ ipcRenderer: ipc });
    const store = (await import("@reduxjs/toolkit")).configureStore({
      reducer: () => ({}),
    });

    runtime.bindStore(store);
    await runtime.start();

    const registry = freshGet();
    expect(typeof registry.get).toBe("function");
    expect(typeof registry.on).toBe("function");
  });

  it("hydrateSnapshot with announcedPlugins builds gate + sends ack with epoch, no bridge", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      announcedPlugins: [
        {
          pluginId: "@test/announced",
          access: ["data:some.label"],
          epoch: 2,
        },
      ],
      pluginPaths: {},
    });

    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Ack should have been sent for the announced plugin with epoch.
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) =>
        c[0] === "plugin:activated:ack" &&
        (c[1] as { pluginId: string }).pluginId === "@test/announced"
    );
    expect(ackCalls).toHaveLength(1);
    expect(ackCalls[0][1]).toEqual({ pluginId: "@test/announced", epoch: 2 });

    // No port request should have been made (that's ACTIVATED-only).
    const portCalls = (
      ipc.invoke as ReturnType<typeof vi.fn>
    ).mock.calls.filter((c: unknown[]) => c[0] === "plugin:request-port");
    expect(portCalls).toHaveLength(0);

    await runtime.shutdown();
  });

  it("hydrateSnapshot processes announcedPlugins alongside activePlugins with epoch", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [
        {
          pluginId: "@test/active",
          access: [],
          version: "0.1.0",
          source: "dev" as const,
          trust: "unsigned",
          epoch: 1,
        },
      ],
      announcedPlugins: [
        { pluginId: "@test/announced", access: ["data:foo"], epoch: 3 },
      ],
      pluginPaths: {},
    });

    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Both should have acks with epochs.
    const ackCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => c[0] === "plugin:activated:ack"
    );
    // announced ack + active ack
    expect(ackCalls).toHaveLength(2);
    expect(ackCalls[0][1]).toEqual({ pluginId: "@test/announced", epoch: 3 });
    expect(ackCalls[1][1]).toEqual({ pluginId: "@test/active", epoch: 1 });

    // Port request only for the active plugin.
    const portCalls = (
      ipc.invoke as ReturnType<typeof vi.fn>
    ).mock.calls.filter((c: unknown[]) => c[0] === "plugin:request-port");
    expect(portCalls).toHaveLength(1);
    expect(portCalls[0][1]).toEqual({ pluginId: "@test/active" });

    await runtime.shutdown();
  });
});

describe("buildRendererDataNamespace non-function callback rejection", () => {
  afterEach(() => {
    __resetRendererEntryRegistryForTests();
  });

  it("ctx.data.on(key, notAFunction) throws TypeError naming the function and key", async () => {
    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };

    // Register a mock renderer entry that captures the activation context.
    let capturedCtx: RendererActivationContext<never> | null = null;
    storeEntry("@test/bad-cb", {
      register: () => {},
      activate: (ctx: RendererActivationContext<never>) => {
        capturedCtx = ctx;
      },
      deactivate: () => {},
    });

    const runtime = new RendererPluginRuntime({ ipcRenderer: ipc });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    // Dispatch PLUGIN_ACTIVATED to trigger runActivateHook.
    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: "@test/bad-cb",
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });

    // Let the async activate() settle.
    await new Promise((r) => setTimeout(r, 10));

    expect(capturedCtx).not.toBeNull();
    expect(() =>
      capturedCtx!.data.on("my.key", { not: "a function" } as never)
    ).toThrow(TypeError);
    expect(() =>
      capturedCtx!.data.on("my.key", { not: "a function" } as never)
    ).toThrow(/data\.on\(\)/);
    expect(() =>
      capturedCtx!.data.on("my.key", { not: "a function" } as never)
    ).toThrow(/my\.key/);

    await runtime.shutdown();
  });
});
