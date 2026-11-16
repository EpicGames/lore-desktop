// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for mainStoreClient — the main-side data bridge IPC client.
// Covers per-label access gate checks and the re-drive path.

import { GrantDenied } from "@lore-vcs/desktop-plugins-sdk";
import { ipcEvent } from "@shared/ipcEvents";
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

type IpcOnHandler = (event: unknown, payload: unknown) => void;

interface FakeIpcMain {
  on: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
  listeners: Record<string, IpcOnHandler[]>;
}

function makeFakeIpcMain(): FakeIpcMain {
  const listeners: Record<string, IpcOnHandler[]> = {};
  return {
    on: vi.fn((ch: string, fn: IpcOnHandler) => {
      (listeners[ch] ??= []).push(fn);
    }),
    removeListener: vi.fn((ch: string, fn: IpcOnHandler) => {
      const arr = listeners[ch];
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    }),
    listeners,
  };
}

interface FakeBrowserWindow {
  webContents: {
    isDestroyed: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    id: number;
  };
  isDestroyed: ReturnType<typeof vi.fn>;
}

function makeFakeWindow(): FakeBrowserWindow {
  return {
    webContents: {
      isDestroyed: vi.fn(() => false),
      send: vi.fn(),
      id: 1,
    },
    isDestroyed: vi.fn(() => false),
  };
}

// Gate helper: builds an AccessGate from raw grant strings.
async function buildGate(pluginId: string, access: readonly string[]) {
  const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");
  return makeGate(
    { pluginId, grants: parseAccess(access) },
    { onDenial: () => {} }
  );
}

describe("mainStoreClient", () => {
  let ipcMain: FakeIpcMain;
  let win: FakeBrowserWindow;

  beforeEach(() => {
    vi.useFakeTimers();
    ipcMain = makeFakeIpcMain();
    win = makeFakeWindow();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  async function loadFresh() {
    vi.resetModules();
    return await import("../mainStoreClient");
  }

  // -- per-label gate checks ----------------------------------------------

  describe("createDataForPlugin without data grant for label", () => {
    it("get rejects with GrantDenied without sending IPC", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/no-read", []);
      const data = handle.createDataForPlugin("@test/no-read", gate);

      await expect(data.get("some.label")).rejects.toThrow(GrantDenied);
      await expect(data.get("some.label")).rejects.toThrow(/some\.label/);
      expect(win.webContents.send).not.toHaveBeenCalled();

      handle.shutdown();
    });

    it("on throws GrantDenied synchronously without sending IPC", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/no-read", []);
      const data = handle.createDataForPlugin("@test/no-read", gate);

      expect(() => data.on("some.label", () => {})).toThrow(GrantDenied);
      expect(() => data.on("some.label", () => {})).toThrow(/some\.label/);
      expect(win.webContents.send).not.toHaveBeenCalled();

      handle.shutdown();
    });
  });

  describe("createDataForPlugin with data grant for label", () => {
    it("get sends IPC and resolves on reply", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/has-read", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/has-read", gate);

      // Mark ready so the barrier resolves.
      handle.markPluginReady("@test/has-read");

      const promise = data.get("some.label");
      // Let the readiness microtask flush.
      await vi.advanceTimersByTimeAsync(0);

      // Should have sent IPC.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const [channel, payload] = win.webContents.send.mock.calls[0] as [
        string,
        { id: number; op: string; pluginId: string; label: string },
      ];
      expect(channel).toBe(ipcEvent.PLUGIN_STORE_INVOKE);
      expect(payload.op).toBe("get");
      expect(payload.pluginId).toBe("@test/has-read");
      expect(payload.label).toBe("some.label");

      // Simulate reply.
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      replyHandler!(
        { sender: { id: 1 } },
        { id: payload.id, result: "the-value" }
      );

      await expect(promise).resolves.toBe("the-value");

      handle.shutdown();
    });

    it("on sends IPC subscribe and receives emit values", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/has-read", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/has-read", gate);

      // Mark ready so the subscribe send proceeds.
      handle.markPluginReady("@test/has-read");

      const cb = vi.fn();
      const disposable = data.on("some.label", cb);

      // Let the readiness microtask flush.
      await vi.advanceTimersByTimeAsync(0);

      // Should have sent IPC.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const [, payload] = win.webContents.send.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ];
      expect(payload["op"]).toBe("subscribe");

      // Simulate subscribe ack.
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      replyHandler!(
        { sender: { id: 1 } },
        { id: payload["id"], result: payload["subscriptionId"] }
      );

      // Simulate emit.
      const emitHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_EMIT]?.[0];
      emitHandler!(null, {
        subscriptionId: payload["subscriptionId"],
        value: 42,
      });

      expect(cb).toHaveBeenCalledWith(42);

      disposable.dispose();
      handle.shutdown();
    });
  });

  // -- re-drive -----------------------------------------------------------

  describe("re-drive on PLUGIN_STORE_RENDERER_READY", () => {
    it("re-drives subscriptions correctly", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      handle.markPluginReady("@test/has-read");

      const gate = await buildGate("@test/has-read", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/has-read", gate);

      const cb = vi.fn();
      data.on("some.label", cb);

      // Let the readiness microtask flush so the subscribe send proceeds.
      await vi.advanceTimersByTimeAsync(0);

      // Ack the initial subscribe.
      const initialPayload = win.webContents.send.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      replyHandler!(
        { sender: { id: 1 } },
        {
          id: initialPayload["id"],
          result: initialPayload["subscriptionId"],
        }
      );

      win.webContents.send.mockClear();

      // Fire RENDERER_READY to trigger re-drive.
      const readyHandler =
        ipcMain.listeners[ipcEvent.PLUGIN_STORE_RENDERER_READY]?.[0];
      readyHandler!(null, undefined);

      // Should have re-sent the subscribe.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const [channel, redrivePayload] = win.webContents.send.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ];
      expect(channel).toBe(ipcEvent.PLUGIN_STORE_INVOKE);
      expect(redrivePayload["op"]).toBe("subscribe");
      expect(redrivePayload["subscriptionId"]).toBe(
        initialPayload["subscriptionId"]
      );
      handle.shutdown();
    });
  });

  // -- per-plugin teardown ------------------------------------------------

  // Helper: subscribe a plugin and ack the initial subscribe IPC so the
  // subscription is fully established. Marks the plugin ready so the
  // deferred subscribe send proceeds. Returns the subscriptionId.
  async function subscribeAndAck(
    handle: ReturnType<
      Awaited<ReturnType<typeof loadFresh>>["attachMainStoreClient"]
    >,
    pluginId: string,
    label: string,
    cb: (v: unknown) => void
  ): Promise<{ subscriptionId: string; disposable: { dispose(): void } }> {
    handle.markPluginReady(pluginId);
    const gate = await buildGate(pluginId, [`data:${label}`]);
    const data = handle.createDataForPlugin(pluginId, gate);
    const disposable = data.on(label, cb);

    // Let the readiness microtask flush so the subscribe send proceeds.
    await vi.advanceTimersByTimeAsync(0);

    const payload = win.webContents.send.mock.calls.at(-1)![1] as Record<
      string,
      unknown
    >;
    const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
    replyHandler!(
      { sender: { id: 1 } },
      { id: payload["id"], result: payload["subscriptionId"] }
    );

    return {
      subscriptionId: payload["subscriptionId"] as string,
      disposable,
    };
  }

  describe("disposeDataForPlugin", () => {
    it("sends unsubscribe for each subscription and stops emits", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const cbA = vi.fn();
      const cbB = vi.fn();
      const { subscriptionId: subA } = await subscribeAndAck(
        handle,
        "@test/plugin-a",
        "label.one",
        cbA
      );
      const { subscriptionId: subB } = await subscribeAndAck(
        handle,
        "@test/plugin-a",
        "label.two",
        cbB
      );

      win.webContents.send.mockClear();

      handle.disposeDataForPlugin("@test/plugin-a");

      // Two unsubscribe IPCs should have been sent.
      const unsubCalls = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "unsubscribe"
      );
      expect(unsubCalls).toHaveLength(2);
      const unsubIds = unsubCalls.map(
        (c) => (c[1] as Record<string, unknown>)["subscriptionId"]
      );
      expect(unsubIds).toContain(subA);
      expect(unsubIds).toContain(subB);

      // Emits for those subscriptionIds should no longer invoke callbacks.
      const emitHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_EMIT]?.[0];
      emitHandler!(null, { subscriptionId: subA, value: "nope" });
      emitHandler!(null, { subscriptionId: subB, value: "nope" });
      expect(cbA).not.toHaveBeenCalled();
      expect(cbB).not.toHaveBeenCalled();

      handle.shutdown();
    });

    it("does not disturb another plugin's live subscriptions", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const cbA = vi.fn();
      const cbB = vi.fn();
      await subscribeAndAck(handle, "@test/plugin-a", "label.a", cbA);
      const { subscriptionId: subB } = await subscribeAndAck(
        handle,
        "@test/plugin-b",
        "label.b",
        cbB
      );

      handle.disposeDataForPlugin("@test/plugin-a");

      // Plugin B's subscription should still work.
      const emitHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_EMIT]?.[0];
      emitHandler!(null, { subscriptionId: subB, value: "still-alive" });
      expect(cbB).toHaveBeenCalledWith("still-alive");

      handle.shutdown();
    });

    it("re-drive skips torn-down plugin subscriptions", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const cbA = vi.fn();
      const cbB = vi.fn();
      await subscribeAndAck(handle, "@test/plugin-a", "label.a", cbA);
      const { subscriptionId: subB } = await subscribeAndAck(
        handle,
        "@test/plugin-b",
        "label.b",
        cbB
      );

      handle.disposeDataForPlugin("@test/plugin-a");
      win.webContents.send.mockClear();

      // Fire RENDERER_READY.
      const readyHandler =
        ipcMain.listeners[ipcEvent.PLUGIN_STORE_RENDERER_READY]?.[0];
      readyHandler!(null, undefined);

      // Only plugin B's subscription should be re-driven.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const redrivePayload = win.webContents.send.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      expect(redrivePayload["op"]).toBe("subscribe");
      expect(redrivePayload["subscriptionId"]).toBe(subB);

      handle.shutdown();
    });

    it("re-drive includes reactivated plugin subscriptions", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      // Phase 1: subscribe plugin A, then deactivate it.
      const cbOld = vi.fn();
      await subscribeAndAck(handle, "@test/plugin-a", "label.a", cbOld);
      handle.disposeDataForPlugin("@test/plugin-a");

      // Phase 2: reactivate — create a fresh facade and subscribe again.
      const cbNew = vi.fn();
      const { subscriptionId: newSubId } = await subscribeAndAck(
        handle,
        "@test/plugin-a",
        "label.a",
        cbNew
      );

      win.webContents.send.mockClear();

      // Fire RENDERER_READY — the reactivated subscription must be re-driven.
      const readyHandler =
        ipcMain.listeners[ipcEvent.PLUGIN_STORE_RENDERER_READY]?.[0];
      readyHandler!(null, undefined);

      // The NEW subscription should appear in the re-drive.
      const subscribeCalls = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "subscribe"
      );
      expect(subscribeCalls).toHaveLength(1);
      expect(
        (subscribeCalls[0][1] as Record<string, unknown>)["subscriptionId"]
      ).toBe(newSubId);

      handle.shutdown();
    });

    it("reactivation before renderer readiness recovers via re-drive", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      // Phase 1: subscribe plugin A, then deactivate it.
      const cbOld = vi.fn();
      await subscribeAndAck(handle, "@test/plugin-a", "label.a", cbOld);
      handle.disposeDataForPlugin("@test/plugin-a");
      handle.resetPluginReady("@test/plugin-a");

      // Phase 2: reactivate — create a fresh facade and subscribe.
      // Mark ready again for the reactivated plugin.
      handle.markPluginReady("@test/plugin-a");
      const gate = await buildGate("@test/plugin-a", ["data:label.a"]);
      const data = handle.createDataForPlugin("@test/plugin-a", gate);
      const cbNew = vi.fn();
      data.on("label.a", cbNew);

      // Let the readiness microtask flush.
      await vi.advanceTimersByTimeAsync(0);

      const initialPayload = win.webContents.send.mock.calls.at(
        -1
      )![1] as Record<string, unknown>;
      const newSubId = initialPayload["subscriptionId"] as string;

      win.webContents.send.mockClear();

      // Fire RENDERER_READY — the subscription should be re-driven.
      const readyHandler =
        ipcMain.listeners[ipcEvent.PLUGIN_STORE_RENDERER_READY]?.[0];
      readyHandler!(null, undefined);

      const subscribeCalls = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "subscribe"
      );
      expect(subscribeCalls).toHaveLength(1);
      expect(
        (subscribeCalls[0][1] as Record<string, unknown>)["subscriptionId"]
      ).toBe(newSubId);

      // Ack the re-driven subscribe and verify emit delivery.
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      const redrivePayload = subscribeCalls[0][1] as Record<string, unknown>;
      replyHandler!(
        { sender: { id: 1 } },
        { id: redrivePayload["id"], result: newSubId }
      );

      const emitHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_EMIT]?.[0];
      emitHandler!(null, { subscriptionId: newSubId, value: "recovered" });
      expect(cbNew).toHaveBeenCalledWith("recovered");

      handle.shutdown();
    });

    it("is idempotent: double teardown does not throw or double-send", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const cb = vi.fn();
      await subscribeAndAck(handle, "@test/plugin-a", "label.a", cb);

      win.webContents.send.mockClear();

      handle.disposeDataForPlugin("@test/plugin-a");
      const firstCallCount = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "unsubscribe"
      ).length;

      // Second call should be a no-op.
      expect(() => handle.disposeDataForPlugin("@test/plugin-a")).not.toThrow();
      const secondCallCount =
        win.webContents.send.mock.calls.filter(
          (c) => (c[1] as Record<string, unknown>)["op"] === "unsubscribe"
        ).length - firstCallCount;
      expect(secondCallCount).toBe(0);

      handle.shutdown();
    });

    it("is safe after author already disposed a subscription manually", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const cb = vi.fn();
      const { disposable } = await subscribeAndAck(
        handle,
        "@test/plugin-a",
        "label.a",
        cb
      );

      // Author disposes manually first.
      disposable.dispose();
      win.webContents.send.mockClear();

      // Per-plugin teardown should not throw or send another unsubscribe.
      expect(() => handle.disposeDataForPlugin("@test/plugin-a")).not.toThrow();
      const unsubCalls = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "unsubscribe"
      );
      expect(unsubCalls).toHaveLength(0);

      handle.shutdown();
    });
  });

  // -- non-function callback rejection ------------------------------------

  describe("createDataForPlugin non-function callback rejection", () => {
    it("on(key, args, notAFunction) throws TypeError naming the function and key", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/bad-cb", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/bad-cb", gate);

      expect(() =>
        data.on("some.label", { some: "args" }, undefined as never)
      ).toThrow(TypeError);
      expect(() =>
        data.on("some.label", { some: "args" }, undefined as never)
      ).toThrow(/data\.on\(\)/);
      expect(() =>
        data.on("some.label", { some: "args" }, undefined as never)
      ).toThrow(/some\.label/);

      handle.shutdown();
    });
  });

  // -- readiness barrier --------------------------------------------------

  describe("readiness barrier", () => {
    it("invokeGet resolves only after markPluginReady", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/barrier", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/barrier", gate);

      const promise = data.get("some.label");

      // Flush microtasks — IPC should NOT have been sent yet.
      await vi.advanceTimersByTimeAsync(0);
      expect(win.webContents.send).not.toHaveBeenCalled();

      // Now mark ready.
      handle.markPluginReady("@test/barrier");
      await vi.advanceTimersByTimeAsync(0);

      // IPC should now have been sent.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const [channel, payload] = win.webContents.send.mock.calls[0] as [
        string,
        { id: number; op: string },
      ];
      expect(channel).toBe(ipcEvent.PLUGIN_STORE_INVOKE);
      expect(payload.op).toBe("get");

      // Simulate reply.
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      replyHandler!(
        { sender: { id: 1 } },
        { id: payload.id, result: "ready-value" }
      );

      await expect(promise).resolves.toBe("ready-value");

      handle.shutdown();
    });

    it("invokeGet times out with clear message when never ready", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/timeout", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/timeout", gate);

      const promise = data.get("some.label");
      // Prevent unhandled-rejection noise during timer advancement.
      promise.catch(() => {});

      // Advance past the timeout.
      await vi.advanceTimersByTimeAsync(30_000);

      await expect(promise).rejects.toThrow(
        /timed out waiting for the renderer to register plugin @test\/timeout/
      );
      // IPC should never have been sent.
      expect(win.webContents.send).not.toHaveBeenCalled();

      handle.shutdown();
    });

    it("subscribe send deferred until ready", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/deferred", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/deferred", gate);

      const cb = vi.fn();
      data.on("some.label", cb);

      // Flush microtasks — subscribe IPC should NOT have been sent.
      await vi.advanceTimersByTimeAsync(0);
      expect(win.webContents.send).not.toHaveBeenCalled();

      // Mark ready.
      handle.markPluginReady("@test/deferred");
      await vi.advanceTimersByTimeAsync(0);

      // Subscribe IPC should now have been sent.
      expect(win.webContents.send).toHaveBeenCalledTimes(1);
      const [, payload] = win.webContents.send.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ];
      expect(payload["op"]).toBe("subscribe");

      handle.shutdown();
    });

    it("dispose-before-ready prevents subscribe send", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/early-dispose", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/early-dispose", gate);

      const cb = vi.fn();
      const disposable = data.on("some.label", cb);

      // Dispose before marking ready.
      disposable.dispose();

      // Now mark ready.
      handle.markPluginReady("@test/early-dispose");
      await vi.advanceTimersByTimeAsync(0);

      // No subscribe IPC should have been sent (only the unsubscribe from
      // dispose, but since the client wasn't attached/ready, even that may
      // be skipped — the key assertion is no "subscribe" op).
      const subscribeCalls = win.webContents.send.mock.calls.filter(
        (c) => (c[1] as Record<string, unknown>)["op"] === "subscribe"
      );
      expect(subscribeCalls).toHaveLength(0);

      handle.shutdown();
    });

    it("gate denial is synchronous/immediate without waiting for readiness", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      // No data grant — gate will deny.
      const gate = await buildGate("@test/denied", []);
      const data = handle.createDataForPlugin("@test/denied", gate);

      // get rejects immediately with GrantDenied, no waiting.
      await expect(data.get("some.label")).rejects.toThrow(GrantDenied);

      // on throws synchronously.
      expect(() => data.on("some.label", () => {})).toThrow(GrantDenied);

      // No IPC sent, no readiness waited on.
      expect(win.webContents.send).not.toHaveBeenCalled();

      handle.shutdown();
    });

    it("in-flight get settles promptly when resetPluginReady fires mid-call", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/inflight", ["data:some.label"]);
      const data = handle.createDataForPlugin("@test/inflight", gate);

      // Start a get while readiness is unresolved — it blocks on the barrier.
      const promise = data.get("some.label");
      // Suppress unhandled-rejection noise.
      promise.catch(() => {});

      await vi.advanceTimersByTimeAsync(0);
      // No IPC yet — still waiting on readiness.
      expect(win.webContents.send).not.toHaveBeenCalled();

      // Deactivate mid-call: reset the readiness barrier.
      handle.resetPluginReady("@test/inflight");

      // Flush microtasks — the promise should settle WITHOUT advancing
      // timers to the 30s timeout. If the fix is missing, the promise
      // stays pending here and only rejects after 30s.
      await vi.advanceTimersByTimeAsync(0);

      // The call should have proceeded to client.invoke() and sent IPC.
      // (The renderer would deny it, but the point is it didn't stall.)
      expect(win.webContents.send).toHaveBeenCalledTimes(1);

      // Simulate a renderer rejection (plugin not active).
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      const payload = win.webContents.send.mock.calls[0][1] as {
        id: number;
      };
      replyHandler!(
        { sender: { id: 1 } },
        { id: payload.id, error: "Plugin @test/inflight is not active" }
      );

      await expect(promise).rejects.toThrow(/not active/);

      handle.shutdown();
    });

    it("resetPluginReady causes next get to wait again", async () => {
      const { attachMainStoreClient } = await loadFresh();
      const handle = attachMainStoreClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const gate = await buildGate("@test/reset", ["data:some.label"]);

      // First activation cycle.
      handle.markPluginReady("@test/reset");
      const data1 = handle.createDataForPlugin("@test/reset", gate);
      const p1 = data1.get("some.label");
      await vi.advanceTimersByTimeAsync(0);
      expect(win.webContents.send).toHaveBeenCalledTimes(1);

      // Simulate reply for first get.
      const replyHandler = ipcMain.listeners[ipcEvent.PLUGIN_STORE_REPLY]?.[0];
      const payload1 = win.webContents.send.mock.calls[0][1] as {
        id: number;
      };
      replyHandler!({ sender: { id: 1 } }, { id: payload1.id, result: "v1" });
      await expect(p1).resolves.toBe("v1");

      // Reset readiness (simulates deactivation).
      handle.resetPluginReady("@test/reset");
      win.webContents.send.mockClear();

      // Second activation cycle — get should wait again.
      const data2 = handle.createDataForPlugin("@test/reset", gate);
      const p2 = data2.get("some.label");
      await vi.advanceTimersByTimeAsync(0);
      expect(win.webContents.send).not.toHaveBeenCalled();

      // Mark ready again.
      handle.markPluginReady("@test/reset");
      await vi.advanceTimersByTimeAsync(0);
      expect(win.webContents.send).toHaveBeenCalledTimes(1);

      const payload2 = win.webContents.send.mock.calls[0][1] as {
        id: number;
      };
      replyHandler!({ sender: { id: 1 } }, { id: payload2.id, result: "v2" });
      await expect(p2).resolves.toBe("v2");

      handle.shutdown();
    });
  });
});
