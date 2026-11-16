// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the main-side PluginPort wrapper around MessagePortMain.
//
// We don't have Electron's MessagePortMain available in vitest's Node
// environment, so we use the web-standard MessageChannel + MessagePort
// (available in Node ≥ 15 via worker_threads / Node ≥ 19 globally) as
// a structural stand-in. The wrapper is duck-typed against the Electron
// MessagePortMain API surface (postMessage, on("message"), close, start)
// and the tests construct a stand-in matching that surface.

import { describe, expect, it, vi } from "vitest";

import { createMainPluginPort } from "../pluginPort";

interface FakeMessagePortMain {
  postMessage(payload: unknown): void;
  on(event: "message" | "close", handler: (...args: unknown[]) => void): void;
  off(event: "message" | "close", handler: (...args: unknown[]) => void): void;
  close(): void;
  start(): void;
}

interface FakeChannel {
  port1: FakeMessagePortMain;
  port2: FakeMessagePortMain;
  fireToPort1(data: unknown): void;
  port2Sends: unknown[];
  port1Closed: boolean;
  port1Started: boolean;
}

function createFakeChannel(): FakeChannel {
  const port2Sends: unknown[] = [];
  const messageListeners: Array<(...args: unknown[]) => void> = [];
  let port1Closed = false;
  let port1Started = false;

  const port1: FakeMessagePortMain = {
    postMessage(payload) {
      // port1 -> port2
      port2Sends.push(payload);
    },
    on(event, handler) {
      if (event === "message") messageListeners.push(handler);
    },
    off(event, handler) {
      if (event === "message") {
        const idx = messageListeners.indexOf(handler);
        if (idx >= 0) messageListeners.splice(idx, 1);
      }
    },
    close() {
      port1Closed = true;
    },
    start() {
      port1Started = true;
    },
  };

  const port2: FakeMessagePortMain = {
    postMessage(payload) {
      // port2 -> port1: deliver to port1 listeners as Electron's
      // 'message' event with { data } shape.
      const evt = { data: payload };
      for (const h of messageListeners.slice()) h(evt);
    },
    on() {
      // intentionally empty
    },
    off() {
      // intentionally empty
    },
    close() {
      // intentionally empty
    },
    start() {
      // intentionally empty
    },
  };

  return {
    port1,
    port2,
    get port1Closed() {
      return port1Closed;
    },
    get port1Started() {
      return port1Started;
    },
    get port2Sends() {
      return port2Sends;
    },
    fireToPort1(data) {
      const evt = { data };
      for (const h of messageListeners.slice()) h(evt);
    },
  } as FakeChannel;
}

describe("createMainPluginPort", () => {
  it("postMessage sends through the wrapped MessagePortMain", () => {
    const ch = createFakeChannel();
    const port = createMainPluginPort(ch.port1);
    port.postMessage({ kind: "hello" });
    expect(ch.port2Sends).toEqual([{ kind: "hello" }]);
  });

  it("starts the port eagerly (Electron requirement)", () => {
    const ch = createFakeChannel();
    createMainPluginPort(ch.port1);
    expect(ch.port1Started).toBe(true);
  });

  it("onMessage delivers inbound messages and dispose unsubscribes", () => {
    const ch = createFakeChannel();
    const port = createMainPluginPort(ch.port1);
    const handler = vi.fn();
    const sub = port.onMessage(handler);
    ch.fireToPort1({ inbound: "x" });
    expect(handler).toHaveBeenCalledWith({ inbound: "x" });

    sub.dispose();
    ch.fireToPort1({ inbound: "y" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("dispose closes the wrapped port and makes postMessage a no-op", () => {
    const ch = createFakeChannel();
    const port = createMainPluginPort(ch.port1);
    port.dispose();
    expect(ch.port1Closed).toBe(true);

    port.postMessage({ kind: "after-dispose" });
    expect(ch.port2Sends).toEqual([]);
  });

  it("dispose stops further inbound delivery to handlers", () => {
    const ch = createFakeChannel();
    const port = createMainPluginPort(ch.port1);
    const handler = vi.fn();
    port.onMessage(handler);
    port.dispose();
    ch.fireToPort1({ inbound: "x" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("activate -> fire -> deactivate -> fire is silently dropped without throwing on either side", () => {
    const ch = createFakeChannel();
    const port = createMainPluginPort(ch.port1);
    port.postMessage({ before: 1 });
    expect(ch.port2Sends).toEqual([{ before: 1 }]);

    // Simulate the deactivate path.
    port.dispose();

    // Post-dispose postMessage is a no-op (no throw, no delivery).
    expect(() => port.postMessage({ after: 1 })).not.toThrow();
    expect(ch.port2Sends).toEqual([{ before: 1 }]);
  });
});
