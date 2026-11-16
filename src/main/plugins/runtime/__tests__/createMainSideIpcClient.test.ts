// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Drives createMainSideIpcClient directly with mock channels, asserting the
// pending-map, monotonic-id, timeout, shutdown, and sender-pinning semantics.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMainSideIpcClient } from "../createMainSideIpcClient";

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

function makeFakeWindow(webContentsId = 42) {
  return {
    webContents: {
      id: webContentsId,
      isDestroyed: vi.fn(() => false),
      send: vi.fn(),
    },
    isDestroyed: vi.fn(() => false),
  };
}

const INVOKE = "fake:invoke";
const REPLY = "fake:reply";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("createMainSideIpcClient", () => {
  it("send injects monotonic id alongside caller body", () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    void client.invoke({ name: "doThing", args: { x: 1 } });
    void client.invoke({ name: "doOtherThing", args: { y: 2 } });

    expect(win.webContents.send).toHaveBeenCalledTimes(2);
    const [ch1, p1] = win.webContents.send.mock.calls[0];
    const [ch2, p2] = win.webContents.send.mock.calls[1];
    expect(ch1).toBe(INVOKE);
    expect(ch2).toBe(INVOKE);
    expect(p1).toMatchObject({ name: "doThing", args: { x: 1 } });
    expect(p2).toMatchObject({ name: "doOtherThing", args: { y: 2 } });
    expect((p1 as { id: number }).id).not.toBe((p2 as { id: number }).id);
  });

  it("resolves on { id, result } reply", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    const p = client.invoke({ name: "x" });
    const id = (win.webContents.send.mock.calls[0][1] as { id: number }).id;
    ipcMain.listeners[REPLY][0](
      { sender: { id: win.webContents.id } },
      { id, result: "ok" }
    );
    await expect(p).resolves.toBe("ok");
  });

  it("rejects on { id, error } reply preserving the message", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    const p = client.invoke({ name: "x" });
    const id = (win.webContents.send.mock.calls[0][1] as { id: number }).id;
    ipcMain.listeners[REPLY][0](
      { sender: { id: win.webContents.id } },
      { id, error: "boom" }
    );
    await expect(p).rejects.toThrow("boom");
  });

  it("rejects after configured timeout", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
      timeoutMs: 5_000,
    });

    const p = client.invoke({ name: "x" });
    vi.advanceTimersByTime(5_001);
    await expect(p).rejects.toThrow(/timed out/i);
  });

  it("custom timeoutMessage overrides the default", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
      timeoutMs: 1_000,
    });

    const p = client.invoke(
      { name: "x" },
      { timeoutMessage: "method foo timed out after 1000ms" }
    );
    vi.advanceTimersByTime(1_001);
    await expect(p).rejects.toThrow("method foo timed out after 1000ms");
  });

  it("rejects pending requests on shutdown and removes the listener", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    const p = client.invoke({ name: "x" });
    expect(ipcMain.listeners[REPLY].length).toBe(1);
    client.shutdown();
    expect(ipcMain.listeners[REPLY].length).toBe(0);
    await expect(p).rejects.toThrow(/shut down before reply arrived/i);
  });

  it("rejects invoke calls after shutdown", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    client.shutdown();
    await expect(client.invoke({ name: "x" })).rejects.toThrow(/not attached/i);
  });

  it("rejects when mainWindow is destroyed before send", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    win.isDestroyed.mockReturnValue(true);
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    await expect(client.invoke({ name: "x" })).rejects.toThrow(
      /mainWindow is destroyed/i
    );
  });

  it("ignores replies for unknown ids", () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
    });

    const handler = ipcMain.listeners[REPLY][0];
    expect(() => handler({}, { id: 999, result: "ghost" })).not.toThrow();
  });

  it("with sender-pinning, ignores replies from a foreign webContents id", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow(42);
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
      senderPinning: true,
    });

    const p = client.invoke({ name: "x" });
    const id = (win.webContents.send.mock.calls[0][1] as { id: number }).id;
    const handler = ipcMain.listeners[REPLY][0];
    // Foreign sender — should be ignored.
    handler({ sender: { id: 99 } }, { id, result: "intruder" });
    // Pending should still be live; legit reply resolves.
    handler({ sender: { id: 42 } }, { id, result: "ok" });
    await expect(p).resolves.toBe("ok");
  });

  it("with sender-pinning, ignores replies with no sender id (strict)", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow(42);
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
      senderPinning: true,
    });

    const p = client.invoke({ name: "x" });
    const id = (win.webContents.send.mock.calls[0][1] as { id: number }).id;
    const handler = ipcMain.listeners[REPLY][0];
    // No sender on the event — treated as foreign and rejected.
    handler({}, { id, result: "synthetic" });
    // Legit reply still works once a matching sender arrives.
    handler({ sender: { id: 42 } }, { id, result: "legit" });
    await expect(p).resolves.toBe("legit");
  });

  it("with sender-pinning off, accepts replies regardless of sender id", async () => {
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow(42);
    const client = createMainSideIpcClient({
      ipcMain: ipcMain as unknown as Electron.IpcMain,
      mainWindow: win as unknown as Electron.BrowserWindow,
      invokeChannel: INVOKE,
      replyChannel: REPLY,
      label: "fakeClient",
      senderPinning: false,
    });

    const p = client.invoke({ name: "x" });
    const id = (win.webContents.send.mock.calls[0][1] as { id: number }).id;
    ipcMain.listeners[REPLY][0]({ sender: { id: 99 } }, { id, result: "fine" });
    await expect(p).resolves.toBe("fine");
  });
});
