// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type PluginManifest } from "@lore-vcs/desktop-plugins-sdk";
import { ipcEvent, PLUGIN_BRIDGE_INVOKE_CHANNELS } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as ActivationEventBusModule from "../activationEventBus";
import type { PluginPhase } from "@shared/plugins/pluginLifecycle";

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
const { initRendererBridgeServer } = await import("../rendererBridgeServer");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

type Handler = (event: unknown, ...args: unknown[]) => unknown;

interface FakeIpcMain {
  handle: ReturnType<typeof vi.fn>;
  removeHandler: ReturnType<typeof vi.fn>;
  handlers: Record<string, Handler>;
}

function makeFakeIpcMain(): FakeIpcMain {
  const handlers: Record<string, Handler> = {};
  return {
    handle: vi.fn((ch: string, fn: Handler) => {
      handlers[ch] = fn;
    }),
    removeHandler: vi.fn((ch: string) => {
      delete handlers[ch];
    }),
    handlers,
  };
}

function manifest(overrides?: Partial<PluginManifest>): PluginManifest {
  return {
    id: overrides?.id ?? "@urc/hello",
    version: "1.0.0",
    enginesLore: "^1.0.0",
    main: "./main.js",
    access: overrides?.access ?? [],
    ...overrides,
  } as PluginManifest;
}

interface Harness {
  ipcMain: FakeIpcMain;
  dispatcher: ReturnType<typeof createEventDispatcher>;
  broadcastToRenderers: ReturnType<typeof vi.fn>;
  getInstalledManifest: ReturnType<typeof vi.fn>;
  getPhase: ReturnType<typeof vi.fn>;
  busEmit: ReturnType<typeof vi.fn>;
  wakePlugin: ReturnType<typeof vi.fn>;
  server: ReturnType<typeof initRendererBridgeServer>;
  invoke: (channel: string, envelope: unknown) => Promise<unknown>;
}

function makeHarness(opts?: {
  manifests?: Record<string, PluginManifest>;
  // Per-plugin phase overrides. Defaults to "active" for every manifest key
  // so existing tests keep passing without changes.
  phases?: Record<string, PluginPhase>;
}): Harness {
  const ipcMain = makeFakeIpcMain();
  const dispatcher = createEventDispatcher();
  const broadcastToRenderers = vi.fn();
  const manifests = opts?.manifests ?? {};
  // Default: every manifest key is "active" unless overridden.
  const phases: Record<string, PluginPhase> = { ...opts?.phases };
  for (const id of Object.keys(manifests)) {
    if (!(id in phases)) phases[id] = "active";
  }
  const getInstalledManifest = vi.fn(
    (pluginId: string): PluginManifest | undefined => manifests[pluginId]
  );
  const getPhase = vi.fn(
    (pluginId: string): PluginPhase | undefined => phases[pluginId]
  );

  const busEmit = vi.fn();
  const wakePlugin = vi.fn(async () => true);

  const server = initRendererBridgeServer({
    ipcMain: ipcMain as unknown as Electron.IpcMain,
    dispatcher,
    getInstalledManifest,
    getPhase,
    broadcastToRenderers,
    eventBus: {
      emit: busEmit,
      on: vi.fn(() => ({ dispose: vi.fn() })),
      dispose: vi.fn(),
    } as unknown as ReturnType<
      ActivationEventBusModule["createActivationEventBus"]
    >,
    wakePlugin,
  });

  async function invoke(
    channel: string,
    envelope: unknown,
    senderId?: number
  ): Promise<unknown> {
    const handler = ipcMain.handlers[channel];
    if (!handler) throw new Error(`no handler for ${channel}`);
    const event =
      typeof senderId === "number" ? { sender: { id: senderId } } : {};
    return handler(event as unknown, envelope);
  }

  return {
    ipcMain,
    dispatcher,
    broadcastToRenderers,
    getInstalledManifest,
    getPhase,
    busEmit,
    wakePlugin,
    server,
    invoke,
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
  vi.useRealTimers();
});

describe("initRendererBridgeServer — setup", () => {
  it("registers handlers for all owned plugin:* channels", () => {
    const h = makeHarness();
    const owned = [
      ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
      ipcEvent.PLUGIN_EVENT_UNSUBSCRIBE,
      ipcEvent.PLUGIN_LOG,
      ipcEvent.PLUGIN_BRIDGE_DISPOSE,
    ];
    for (const ch of owned) {
      expect(h.ipcMain.handlers[ch]).toBeDefined();
    }
    // Broadcast-only channels are main -> renderer and must NOT be registered.
    expect(h.ipcMain.handlers[ipcEvent.PLUGIN_EVENT_BROADCAST]).toBeUndefined();
    expect(h.ipcMain.handlers[ipcEvent.PLUGIN_ACTIVATED]).toBeUndefined();
    expect(h.ipcMain.handlers[ipcEvent.PLUGIN_DEACTIVATED]).toBeUndefined();
  });
});

describe("initRendererBridgeServer — PLUGIN_EVENT_SUBSCRIBE / UNSUBSCRIBE", () => {
  it("forwards to dispatcher.subscribe with manifest events", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    const dispatcherSpy = vi.spyOn(h.dispatcher, "subscribe");

    const subscriptionId = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    expect(typeof subscriptionId).toBe("string");
    expect(dispatcherSpy).toHaveBeenCalledWith(
      "@urc/hello",
      expect.objectContaining({ check: expect.any(Function) }),
      "file:opened",
      expect.any(Function)
    );
  });

  it("dispatcher's handler broadcasts to renderers with the right envelope including subscriptionId", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    const subscriptionId = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });

    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    // Dispatcher batches with a 16ms window.
    vi.advanceTimersByTime(20);

    expect(h.broadcastToRenderers).toHaveBeenCalledTimes(1);
    const [channel, payload] = h.broadcastToRenderers.mock.calls[0];
    expect(channel).toBe(ipcEvent.PLUGIN_EVENT_BROADCAST);
    // The subscriptionId tags the broadcast so the renderer can deliver to
    // exactly the one handler it owns (prevents N^2 fan-out when a plugin
    // holds multiple subs on the same eventType).
    expect(payload).toEqual({
      pluginId: "@urc/hello",
      eventType: "file:opened",
      subscriptionId,
      payloads: [{ path: "/x", name: "x" }],
    });
  });

  it("two subscriptions on the same eventType get distinct subscriptionIds and one broadcast per subscription per emit", async () => {
    vi.useFakeTimers();
    const m = manifest({ id: "@urc/hello", access: ["events:file:opened"] });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    const subA = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    const subB = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    expect(subA).not.toBe(subB);

    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    vi.advanceTimersByTime(20);

    // One broadcast per subscription. Each carries its own subscriptionId so
    // the renderer dispatches to exactly that handler — no cross-firing.
    expect(h.broadcastToRenderers).toHaveBeenCalledTimes(2);
    const ids = h.broadcastToRenderers.mock.calls.map(
      (c) => (c[1] as { subscriptionId: string }).subscriptionId
    );
    expect(ids.sort()).toEqual([subA, subB].sort());
  });

  it("subscribe rejects when event type is not granted (access gate)", async () => {
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });

    await expect(
      h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
        pluginId: "@urc/hello",
        eventType: "file:closed",
      })
    ).rejects.toThrowError(/GrantDenied|denied/);
  });

  it("unsubscribe removes the disposer from the plugin's handle", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    const subscriptionId = (await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    })) as string;

    await h.invoke(ipcEvent.PLUGIN_EVENT_UNSUBSCRIBE, {
      pluginId: "@urc/hello",
      subscriptionId,
    });

    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    vi.advanceTimersByTime(20);
    expect(h.broadcastToRenderers).not.toHaveBeenCalled();
  });

  it("unsubscribe is a no-op when the subscriptionId is unknown", async () => {
    const h = makeHarness();
    await expect(
      h.invoke(ipcEvent.PLUGIN_EVENT_UNSUBSCRIBE, {
        pluginId: "@urc/ghost",
        subscriptionId: "never-existed",
      })
    ).resolves.toBeUndefined();
  });
});

describe("initRendererBridgeServer — PLUGIN_LOG", () => {
  it("logs with the plugin prefix at the given level", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, {
      pluginId: "@urc/hello",
      level: "info",
      args: ["hello", "world"],
    });
    expect(electronLog.info).toHaveBeenCalledWith(
      "[@urc/hello]",
      "hello world"
    );
  });

  it("strips ANSI and newlines to prevent prefix forgery", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, {
      pluginId: "@urc/evil",
      level: "warn",
      args: ["legit\n[@trusted] forged"],
    });
    expect(electronLog.warn).toHaveBeenCalledWith(
      "[@urc/evil]",
      "legit [@trusted] forged"
    );
  });

  it("silently ignores a missing pluginId", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, { level: "info", args: ["x"] });
    expect(electronLog.info).not.toHaveBeenCalled();
  });

  it("rejects envelopes with a non-allow-listed level (Winston-style trace)", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, {
      pluginId: "@urc/hello",
      level: "trace",
      args: ["should not log"],
    });
    expect(electronLog.info).not.toHaveBeenCalledWith(
      "[@urc/hello]",
      "should not log"
    );
    expect(electronLog.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        `PLUGIN_LOG rejected: unknown level "trace" from plugin @urc/hello`
      )
    );
  });

  it("rejects envelopes with a non-allow-listed level (silly)", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, {
      pluginId: "@urc/hello",
      level: "silly",
      args: ["nope"],
    });
    expect(electronLog.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        `PLUGIN_LOG rejected: unknown level "silly" from plugin @urc/hello`
      )
    );
  });

  it("rejects envelopes with a non-string level", async () => {
    const h = makeHarness();
    await h.invoke(ipcEvent.PLUGIN_LOG, {
      pluginId: "@urc/hello",
      level: 42,
      args: ["nope"],
    });
    expect(electronLog.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        `PLUGIN_LOG rejected: unknown level 42 from plugin @urc/hello`
      )
    );
  });
});

describe("initRendererBridgeServer — disposeBridgeForPlugin / PLUGIN_BRIDGE_DISPOSE", () => {
  it("PLUGIN_BRIDGE_DISPOSE cleans up all subscriptions for the plugin", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened", "events:file:closed"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:closed",
    });

    await h.invoke(ipcEvent.PLUGIN_BRIDGE_DISPOSE, {
      pluginId: "@urc/hello",
    });

    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    h.dispatcher.emit("file:closed", { path: "/x" });
    vi.advanceTimersByTime(20);
    expect(h.broadcastToRenderers).not.toHaveBeenCalled();
  });

  it("disposeBridgeForPlugin called directly removes the handle", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });

    h.server.disposeBridgeForPlugin("@urc/hello");

    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    vi.advanceTimersByTime(20);
    expect(h.broadcastToRenderers).not.toHaveBeenCalled();
  });

  it("disposeBridgeForPlugin on unknown plugin is a no-op", () => {
    const h = makeHarness();
    expect(() => h.server.disposeBridgeForPlugin("@urc/ghost")).not.toThrow();
  });
});

describe("initRendererBridgeServer — shutdown", () => {
  it("removes every owned ipcMain handler and disposes every handle", async () => {
    vi.useFakeTimers();
    const m1 = manifest({ id: "@urc/a", access: ["events:file:opened"] });
    const m2 = manifest({ id: "@urc/b", access: ["events:file:closed"] });
    const h = makeHarness({ manifests: { "@urc/a": m1, "@urc/b": m2 } });

    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/a",
      eventType: "file:opened",
    });
    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/b",
      eventType: "file:closed",
    });

    h.server.shutdown();

    // Every owned channel's handler must be gone.
    for (const ch of PLUGIN_BRIDGE_INVOKE_CHANNELS) {
      expect(h.ipcMain.handlers[ch]).toBeUndefined();
      expect(h.ipcMain.removeHandler).toHaveBeenCalledWith(ch);
    }

    // Firing either subscribed event must NOT reach broadcastToRenderers.
    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    h.dispatcher.emit("file:closed", { path: "/x" });
    vi.advanceTimersByTime(20);
    expect(h.broadcastToRenderers).not.toHaveBeenCalled();
  });

  it("PLUGIN_BRIDGE_INVOKE_CHANNELS covers every ipcMain.handle registration", () => {
    const h = makeHarness();
    // Every channel the server registered must appear in the shared
    // constant. Guards against a new invoke channel being added to
    // rendererBridgeServer without being added to the exported list —
    // which would silently leak a handler across shutdown/re-init.
    const handledChannels = Object.keys(h.ipcMain.handlers);
    for (const ch of handledChannels) {
      expect(PLUGIN_BRIDGE_INVOKE_CHANNELS).toContain(ch);
    }
    // And symmetrically: every listed channel must actually have a handler
    // — prevents the list from drifting ahead of the implementation.
    for (const ch of PLUGIN_BRIDGE_INVOKE_CHANNELS) {
      expect(handledChannels).toContain(ch);
    }
  });
});

describe("initRendererBridgeServer — sender pinning (hardening)", () => {
  it("rejects an IPC call whose webContents id differs from the handle's recorded sender", async () => {
    const m = manifest({ id: "@urc/hello", access: ["events:file:opened"] });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    // Subscribe creates the handle, recording webContents id 100.
    await h.invoke(
      ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
      { pluginId: "@urc/hello", eventType: "file:opened" },
      100
    );
    // A subsequent call from a different webContents id must reject.
    // Use PLUGIN_EVENT_SUBSCRIBE which does sender-pinning via resolveAddressable.
    await expect(
      h.invoke(
        ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
        { pluginId: "@urc/hello", eventType: "file:opened" },
        200
      )
    ).rejects.toThrowError(/sender mismatch/);
  });

  it("permits subsequent calls from the same webContents id", async () => {
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    await h.invoke(
      ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
      { pluginId: "@urc/hello", eventType: "file:opened" },
      100
    );
    // Second subscribe from the same sender should succeed.
    await h.invoke(
      ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
      { pluginId: "@urc/hello", eventType: "file:opened" },
      100
    );
    expect(true).toBe(true);
  });

  it("treats absent sender id (test/no-electron event) as bypass — backward compatible", async () => {
    const m = manifest({ id: "@urc/hello", access: ["events:file:opened"] });
    const h = makeHarness({ manifests: { "@urc/hello": m } });
    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    // Re-invoke without an event sender — must not throw.
    await h.invoke(ipcEvent.PLUGIN_EVENT_UNSUBSCRIBE, {
      pluginId: "@urc/hello",
      subscriptionId: "1",
    });
    expect(true).toBe(true);
  });
});

// Dispatcher outputs route through the per-plugin port when alive, and fall
// back to broadcastToRenderers when not. This exercises the
// routeViaPortOrBroadcast helper for event channels by capturing
// the dispatcher subscribe callback and firing it with synthesized payloads.

describe("initRendererBridgeServer — port routing", () => {
  function makeHarnessWithPortRouting(opts?: {
    manifests?: Record<string, PluginManifest>;
    getPluginPort?: (pluginId: string) => Electron.MessagePortMain | null;
  }) {
    const ipcMain = makeFakeIpcMain();
    const dispatcher = createEventDispatcher();
    const broadcastToRenderers = vi.fn();
    const manifests = opts?.manifests ?? {};
    const phases: Record<string, PluginPhase> = {};
    for (const id of Object.keys(manifests)) {
      phases[id] = "active";
    }
    const getInstalledManifest = vi.fn(
      (pluginId: string): PluginManifest | undefined => manifests[pluginId]
    );
    const getPhase = vi.fn(
      (pluginId: string): PluginPhase | undefined => phases[pluginId]
    );

    const server = initRendererBridgeServer({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      dispatcher,
      getInstalledManifest,
      getPhase,
      broadcastToRenderers,
      eventBus: {
        emit: vi.fn(),
        on: vi.fn(() => ({ dispose: vi.fn() })),
        dispose: vi.fn(),
      } as unknown as ReturnType<
        ActivationEventBusModule["createActivationEventBus"]
      >,
      wakePlugin: vi.fn(async () => true),
      getPluginPort: opts?.getPluginPort,
    });

    async function invoke(
      channel: string,
      envelope: unknown,
      senderId?: number
    ): Promise<unknown> {
      const handler = ipcMain.handlers[channel];
      if (!handler) throw new Error(`no handler for ${channel}`);
      const event =
        typeof senderId === "number" ? { sender: { id: senderId } } : {};
      return handler(event as unknown, envelope);
    }

    return {
      server,
      ipcMain,
      dispatcher,
      broadcastToRenderers,
      invoke,
    };
  }

  function makeFakePort() {
    const posts: unknown[] = [];
    const messageListeners: Array<(ev: { data: unknown }) => void> = [];
    const port = {
      postMessage: vi.fn((payload: unknown) => {
        posts.push(payload);
      }),
      // EventEmitter-shaped methods that createMainPluginPort calls.
      on: vi.fn((event: string, handler: (ev: { data: unknown }) => void) => {
        if (event === "message") messageListeners.push(handler);
      }),
      off: vi.fn(),
      removeListener: vi.fn(),
      addListener: vi.fn(),
      once: vi.fn(),
      start: vi.fn(),
      close: vi.fn(),
    } as unknown as Electron.MessagePortMain;
    return { port, posts };
  }

  function tickMicrotasks(): Promise<void> {
    // The producer-side batcher schedules its flush via queueMicrotask.
    // Resolving a Promise drains pending microtasks before assertions.
    return new Promise((resolve) => queueMicrotask(resolve));
  }

  it("with port live: declared events ship via batcher as one coalesced PortMessage", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const portStub = makeFakePort();
    const h = makeHarnessWithPortRouting({
      manifests: { "@urc/hello": m },
      getPluginPort: (id) => (id === "@urc/hello" ? portStub.port : null),
    });

    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });

    h.dispatcher.emit("file:opened", { path: "a.txt" });
    h.dispatcher.emit("file:opened", { path: "b.txt" });

    // The dispatcher's flush is on a 16ms setTimeout; advance fake timers.
    vi.advanceTimersByTime(20);
    // The producer-side batcher schedules its flush via queueMicrotask
    // AFTER the dispatcher's per-item enqueue calls land.
    vi.useRealTimers();
    await tickMicrotasks();

    expect(portStub.posts).toEqual([
      {
        channel: "event:file:opened",
        payloads: [{ path: "a.txt" }, { path: "b.txt" }],
        pluginId: "@urc/hello",
      },
    ]);
    expect(h.broadcastToRenderers).not.toHaveBeenCalledWith(
      ipcEvent.PLUGIN_EVENT_BROADCAST,
      expect.anything()
    );
  });

  it("with no port: declared events fall back to broadcastToRenderers", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarnessWithPortRouting({
      manifests: { "@urc/hello": m },
      getPluginPort: () => null,
    });

    await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });
    h.dispatcher.emit("file:opened", { path: "a.txt" });
    vi.advanceTimersByTime(20);

    expect(h.broadcastToRenderers).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_EVENT_BROADCAST,
      expect.objectContaining({
        pluginId: "@urc/hello",
        eventType: "file:opened",
        payloads: [{ path: "a.txt" }],
      })
    );
  });
});

// Before this, PLUGIN_ON_PAGE had no main-side test at all, and the
// handler emitted onto the activation bus unconditionally — wakePlugin's own
// exists/errored/main-entry checks ran only on the second primitive, after
// the bus event had already gone out for an arbitrary string.
//
// Threat model note, so nobody re-reads this as a security boundary: plugin
// authors are internal/trusted and an unsigned backend is already
// unrestricted Node in main. This is consistency hygiene — PLUGIN_ON_PAGE was
// the only grant-free activation path in a system where every other path is
// gated. Do not "harden" it further on a misreading.
describe("initRendererBridgeServer — PLUGIN_ON_PAGE (wakeability)", () => {
  it("emits the activation event and wakes for an installed plugin with a main entry", async () => {
    const h = makeHarness({
      manifests: { "@urc/hello": manifest({ id: "@urc/hello" }) },
    });

    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
      pluginId: "@urc/hello",
      pageId: "event-log",
    });

    expect(h.busEmit).toHaveBeenCalledWith("onPage:@urc/hello/event-log");
    expect(h.wakePlugin).toHaveBeenCalledWith("@urc/hello");
  });

  it("ignores an uninstalled pluginId — neither activation primitive fires", async () => {
    // The wake-an-arbitrary-string case. Asserting on BOTH primitives is the
    // point: wakePlugin already refused this internally, so a test that only
    // checked wakePlugin's effect would have passed before the fix. The bus
    // emit is the half that was ungated.
    const h = makeHarness({
      manifests: { "@urc/hello": manifest({ id: "@urc/hello" }) },
    });

    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
      pluginId: "@urc/not-installed",
      pageId: "event-log",
    });

    expect(h.busEmit).not.toHaveBeenCalled();
    expect(h.wakePlugin).not.toHaveBeenCalled();
    expect(electronLog.warn).toHaveBeenCalledWith(
      expect.stringContaining("not an installed plugin")
    );
  });

  it("admits an installed plugin with no main entry — its page event may be another plugin's activation event", async () => {
    // The gate is identity, not wakeability: `onPage:<id>/<page>` is a bus
    // event any plugin may declare, so a renderer-only plugin's page must
    // still raise it. wakePlugin refuses the backend-less id itself.
    const h = makeHarness({
      manifests: {
        "@urc/renderer-only": manifest({
          id: "@urc/renderer-only",
          main: undefined,
        }),
      },
    });

    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
      pluginId: "@urc/renderer-only",
      pageId: "event-log",
    });

    expect(h.busEmit).toHaveBeenCalledWith(
      "onPage:@urc/renderer-only/event-log"
    );
    expect(h.wakePlugin).toHaveBeenCalledWith("@urc/renderer-only");
  });

  it("swallows a wakePlugin rejection rather than leaving it unhandled", async () => {
    const h = makeHarness({
      manifests: { "@urc/hello": manifest({ id: "@urc/hello" }) },
    });
    h.wakePlugin.mockRejectedValue(new Error("activation cycle: a -> b -> a"));

    await expect(
      h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
        pluginId: "@urc/hello",
        pageId: "event-log",
      })
    ).resolves.toBeUndefined();
  });

  it("admits a DORMANT plugin — the whole point is to trigger activation", async () => {
    // Guards against over-rejection: it would be easy to "fix" this by reusing
    // the acceptsInbound phase gate, which would refuse `loaded` and break
    // demand activation entirely. Wakeability is a manifest question, not a
    // phase question.
    const h = makeHarness({
      manifests: { "@urc/hello": manifest({ id: "@urc/hello" }) },
      phases: { "@urc/hello": "loaded" },
    });

    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
      pluginId: "@urc/hello",
      pageId: "event-log",
    });

    expect(h.busEmit).toHaveBeenCalledWith("onPage:@urc/hello/event-log");
    expect(h.wakePlugin).toHaveBeenCalledWith("@urc/hello");
  });

  it("ignores malformed envelopes without emitting or waking", async () => {
    const h = makeHarness({
      manifests: { "@urc/hello": manifest({ id: "@urc/hello" }) },
    });

    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, { pluginId: "@urc/hello" });
    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, { pageId: "event-log" });
    await h.invoke(ipcEvent.PLUGIN_ON_PAGE, {
      pluginId: "",
      pageId: "event-log",
    });

    expect(h.busEmit).not.toHaveBeenCalled();
    expect(h.wakePlugin).not.toHaveBeenCalled();
  });
});

describe("initRendererBridgeServer — deactivating plugin rejection", () => {
  it("PLUGIN_EVENT_SUBSCRIBE rejects when plugin is deactivating", async () => {
    // Repro: a subscribe arriving during the 3s deactivate() window
    // must be refused. Without the phase oracle, getActiveManifest would
    // return truthy (this.active is deleted only in the finally AFTER
    // teardown), creating a leaked handle + gate + live subscription.
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({
      manifests: { "@urc/hello": m },
      phases: { "@urc/hello": "deactivating" },
    });

    await expect(
      h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
        pluginId: "@urc/hello",
        eventType: "file:opened",
      })
    ).rejects.toThrowError(/not addressable.*deactivating/);
  });

  it("PLUGIN_EVENT_SUBSCRIBE admits when plugin phase is active", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({
      manifests: { "@urc/hello": m },
      phases: { "@urc/hello": "active" },
    });

    const subscriptionId = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });

    expect(typeof subscriptionId).toBe("string");

    // Verify the subscription is live: emit and check broadcast
    h.dispatcher.emit("file:opened", { path: "/x", name: "x" });
    vi.advanceTimersByTime(20);

    expect(h.broadcastToRenderers).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_EVENT_BROADCAST,
      expect.objectContaining({
        pluginId: "@urc/hello",
        eventType: "file:opened",
      })
    );
  });

  it("PLUGIN_EVENT_SUBSCRIBE admits when plugin phase is loaded — dormant plugin can subscribe", async () => {
    vi.useFakeTimers();
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    const h = makeHarness({
      manifests: { "@urc/hello": m },
      phases: { "@urc/hello": "loaded" },
    });

    const subscriptionId = await h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
      pluginId: "@urc/hello",
      eventType: "file:opened",
    });

    expect(typeof subscriptionId).toBe("string");

    h.dispatcher.emit("file:opened", { path: "/y", name: "y" });
    vi.advanceTimersByTime(20);

    expect(h.broadcastToRenderers).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_EVENT_BROADCAST,
      expect.objectContaining({
        pluginId: "@urc/hello",
        eventType: "file:opened",
      })
    );
  });

  it("PLUGIN_EVENT_SUBSCRIBE rejects when plugin phase is undefined (unknown/uninstalled)", async () => {
    const m = manifest({
      id: "@urc/hello",
      access: ["events:file:opened"],
    });
    // Provide the manifest but NO phase entry — simulates an uninstalled plugin
    // whose manifest is still cached but whose phase was never set.
    const h = makeHarness({
      manifests: { "@urc/hello": m },
      phases: {},
    });
    // Override the default phase auto-population: makeHarness defaults every
    // manifest key to "active". We need to explicitly set no phase.
    h.getPhase.mockImplementation(() => undefined);

    await expect(
      h.invoke(ipcEvent.PLUGIN_EVENT_SUBSCRIBE, {
        pluginId: "@urc/hello",
        eventType: "file:opened",
      })
    ).rejects.toThrowError(/not addressable.*none/);
  });
});
