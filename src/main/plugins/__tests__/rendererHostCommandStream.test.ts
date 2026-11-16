// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for the streaming half of rendererHostCommandClient — the main-side
// HOST_COMMAND_STREAM_INVOKE / HOST_COMMAND_STREAM_FRAME /
// HOST_COMMAND_STREAM_CANCEL protocol. Exercises item delivery, error,
// cancel, inactivity timeout, reload settlement, and sender-pinning.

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
  const listeners: Record<string, IpcOnHandler[]> = Object.create(null);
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

const FAKE_SENDER_ID = 42;

interface FakeWebContents {
  id: number;
  isDestroyed: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
}

interface FakeBrowserWindow {
  webContents: FakeWebContents;
  isDestroyed: ReturnType<typeof vi.fn>;
}

function makeFakeWindow(senderId = FAKE_SENDER_ID): FakeBrowserWindow {
  return {
    webContents: {
      id: senderId,
      isDestroyed: vi.fn(() => false),
      send: vi.fn(),
    },
    isDestroyed: vi.fn(() => false),
  };
}

// The module holds singleton state — re-import for each test to get a clean
// pending-streams map and fresh attach flag.
async function loadFreshClient() {
  vi.resetModules();
  return await import("../rendererHostCommandClient");
}

// Helpers to simulate renderer frames arriving on the frame listener.
function fakeEvent(senderId: number) {
  return { sender: { id: senderId } };
}

function fireFrame(
  ipcMain: FakeIpcMain,
  senderId: number,
  payload: Record<string, unknown>
) {
  const handlers = ipcMain.listeners[ipcEvent.HOST_COMMAND_STREAM_FRAME];
  if (!handlers) return;
  for (const h of handlers) {
    h(fakeEvent(senderId), payload);
  }
}

// Extract the callId from the HOST_COMMAND_STREAM_INVOKE send.
function extractCallId(win: FakeBrowserWindow): string {
  const call = win.webContents.send.mock.calls.find(
    (c: unknown[]) => c[0] === ipcEvent.HOST_COMMAND_STREAM_INVOKE
  );
  if (!call) throw new Error("HOST_COMMAND_STREAM_INVOKE not sent");
  return (call[1] as { callId: string }).callId;
}

// The implementation uses 30_000ms for STREAM_INACTIVITY_TIMEOUT_MS.
const STREAM_INACTIVITY_TIMEOUT_MS = 30_000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("rendererHostCommandClient — streaming", () => {
  it("delivers items in order then calls complete", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const next = vi.fn();
    const error = vi.fn();
    const complete = vi.fn();
    streamRendererHostCommand(
      "host:test.stream",
      { q: 1 },
      { next, error, complete }
    );

    const callId = extractCallId(win);

    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "a",
    });
    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "b",
    });
    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "c",
    });
    fireFrame(ipcMain, FAKE_SENDER_ID, { callId, kind: "call-complete" });

    expect(next).toHaveBeenCalledTimes(3);
    expect(next.mock.calls[0][0]).toBe("a");
    expect(next.mock.calls[1][0]).toBe("b");
    expect(next.mock.calls[2][0]).toBe("c");
    expect(complete).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });

  it("calls error with the message on call-error frame", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const next = vi.fn();
    const error = vi.fn();
    const complete = vi.fn();
    streamRendererHostCommand("host:test.fail", {}, { next, error, complete });

    const callId = extractCallId(win);

    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-error",
      error: "renderer exploded",
    });

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toBeInstanceOf(Error);
    expect((error.mock.calls[0][0] as Error).message).toBe("renderer exploded");
    expect(next).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();

    // Late frames after error are ignored.
    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "late",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("cancel sends HOST_COMMAND_STREAM_CANCEL and settles without complete or error", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const next = vi.fn();
    const error = vi.fn();
    const complete = vi.fn();
    const handle = streamRendererHostCommand(
      "host:test.cancel",
      {},
      { next, error, complete }
    );

    const callId = extractCallId(win);

    // Deliver some items first.
    fireFrame(ipcMain, FAKE_SENDER_ID, { callId, kind: "call-next", value: 1 });
    fireFrame(ipcMain, FAKE_SENDER_ID, { callId, kind: "call-next", value: 2 });
    expect(next).toHaveBeenCalledTimes(2);

    // Cancel mid-stream.
    handle.cancel();

    // A HOST_COMMAND_STREAM_CANCEL should have been sent to the renderer.
    const cancelCall = win.webContents.send.mock.calls.find(
      (c: unknown[]) => c[0] === ipcEvent.HOST_COMMAND_STREAM_CANCEL
    );
    expect(cancelCall).toBeDefined();
    expect((cancelCall![1] as { callId: string }).callId).toBe(callId);

    // Neither complete nor error fires on cancel.
    expect(complete).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();

    // Late frames after cancel are ignored.
    fireFrame(ipcMain, FAKE_SENDER_ID, { callId, kind: "call-next", value: 3 });
    fireFrame(ipcMain, FAKE_SENDER_ID, { callId, kind: "call-complete" });
    expect(next).toHaveBeenCalledTimes(2);
    expect(complete).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("double cancel is a no-op", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const handle = streamRendererHostCommand(
      "host:test.double-cancel",
      {},
      { next: vi.fn(), error: vi.fn(), complete: vi.fn() }
    );

    handle.cancel();
    // Second cancel should not throw.
    expect(() => handle.cancel()).not.toThrow();
  });

  describe("inactivity timeout", () => {
    it("fires error and sends cancel after STREAM_INACTIVITY_TIMEOUT_MS with no frames", async () => {
      const { attachRendererHostCommandClient, streamRendererHostCommand } =
        await loadFreshClient();
      const ipcMain = makeFakeIpcMain();
      const win = makeFakeWindow();
      attachRendererHostCommandClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const error = vi.fn();
      const complete = vi.fn();
      streamRendererHostCommand(
        "host:test.timeout",
        {},
        { next: vi.fn(), error, complete }
      );

      const callId = extractCallId(win);

      vi.advanceTimersByTime(STREAM_INACTIVITY_TIMEOUT_MS);

      expect(error).toHaveBeenCalledTimes(1);
      expect((error.mock.calls[0][0] as Error).message).toMatch(/timed out/i);
      expect(complete).not.toHaveBeenCalled();

      // A cancel should have been sent to the renderer.
      const cancelCall = win.webContents.send.mock.calls.find(
        (c: unknown[]) => c[0] === ipcEvent.HOST_COMMAND_STREAM_CANCEL
      );
      expect(cancelCall).toBeDefined();
      expect((cancelCall![1] as { callId: string }).callId).toBe(callId);
    });

    it("resets the timer on each call-next frame", async () => {
      const { attachRendererHostCommandClient, streamRendererHostCommand } =
        await loadFreshClient();
      const ipcMain = makeFakeIpcMain();
      const win = makeFakeWindow();
      attachRendererHostCommandClient(
        ipcMain as unknown as Electron.IpcMain,
        win as unknown as Electron.BrowserWindow
      );

      const error = vi.fn();
      streamRendererHostCommand(
        "host:test.timeout-reset",
        {},
        { next: vi.fn(), error, complete: vi.fn() }
      );

      const callId = extractCallId(win);

      // Advance to just before the timeout.
      vi.advanceTimersByTime(STREAM_INACTIVITY_TIMEOUT_MS - 1000);
      expect(error).not.toHaveBeenCalled();

      // A call-next resets the timer.
      fireFrame(ipcMain, FAKE_SENDER_ID, {
        callId,
        kind: "call-next",
        value: "x",
      });

      // Advance another near-full window — should NOT timeout because the
      // timer was reset.
      vi.advanceTimersByTime(STREAM_INACTIVITY_TIMEOUT_MS - 1000);
      expect(error).not.toHaveBeenCalled();

      // Now push past the full window from the last reset.
      vi.advanceTimersByTime(1001);
      expect(error).toHaveBeenCalledTimes(1);
      expect((error.mock.calls[0][0] as Error).message).toMatch(/timed out/i);
    });
  });

  it("shutdown drains in-flight streams with a clear error and removes the listener", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    const handle = attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const error1 = vi.fn();
    const complete1 = vi.fn();
    const error2 = vi.fn();
    const complete2 = vi.fn();

    streamRendererHostCommand(
      "host:test.s1",
      {},
      { next: vi.fn(), error: error1, complete: complete1 }
    );
    streamRendererHostCommand(
      "host:test.s2",
      {},
      { next: vi.fn(), error: error2, complete: complete2 }
    );

    handle.shutdown();

    expect(error1).toHaveBeenCalledTimes(1);
    expect((error1.mock.calls[0][0] as Error).message).toMatch(/shut down/i);
    expect(complete1).not.toHaveBeenCalled();

    expect(error2).toHaveBeenCalledTimes(1);
    expect((error2.mock.calls[0][0] as Error).message).toMatch(/shut down/i);
    expect(complete2).not.toHaveBeenCalled();

    // The frame listener should have been removed.
    const frameListeners =
      ipcMain.listeners[ipcEvent.HOST_COMMAND_STREAM_FRAME];
    expect(!frameListeners || frameListeners.length === 0).toBe(true);
  });

  it("ignores frames from a foreign webContents id (sender-pinning)", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow(FAKE_SENDER_ID);
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    const next = vi.fn();
    const error = vi.fn();
    const complete = vi.fn();
    streamRendererHostCommand(
      "host:test.pinned",
      {},
      { next, error, complete }
    );

    const callId = extractCallId(win);

    const FOREIGN_SENDER_ID = 999;

    // Frame from foreign sender — should be ignored.
    fireFrame(ipcMain, FOREIGN_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "intruder",
    });
    expect(next).not.toHaveBeenCalled();

    // Frame from the correct sender — should be delivered.
    fireFrame(ipcMain, FAKE_SENDER_ID, {
      callId,
      kind: "call-next",
      value: "legit",
    });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBe("legit");
  });

  it("sends HOST_COMMAND_STREAM_INVOKE with the correct envelope shape", async () => {
    const { attachRendererHostCommandClient, streamRendererHostCommand } =
      await loadFreshClient();
    const ipcMain = makeFakeIpcMain();
    const win = makeFakeWindow();
    attachRendererHostCommandClient(
      ipcMain as unknown as Electron.IpcMain,
      win as unknown as Electron.BrowserWindow
    );

    streamRendererHostCommand(
      "host:test.envelope",
      { key: "val" },
      { next: vi.fn(), error: vi.fn(), complete: vi.fn() },
      "my-plugin"
    );

    const invokeCall = win.webContents.send.mock.calls.find(
      (c: unknown[]) => c[0] === ipcEvent.HOST_COMMAND_STREAM_INVOKE
    );
    expect(invokeCall).toBeDefined();
    const payload = invokeCall![1] as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: "host:test.envelope",
      args: { key: "val" },
      callerPluginId: "my-plugin",
    });
    expect(payload).not.toHaveProperty("callerCapabilities");
    expect(typeof payload.callId).toBe("string");
  });

  it("errors immediately when called before attach", async () => {
    const { streamRendererHostCommand } = await loadFreshClient();

    const error = vi.fn();
    streamRendererHostCommand(
      "host:test.no-attach",
      {},
      { next: vi.fn(), error, complete: vi.fn() }
    );

    expect(error).toHaveBeenCalledTimes(1);
    expect((error.mock.calls[0][0] as Error).message).toMatch(/not attached/i);
  });
});
