// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the renderer-side PluginPort wrapper around the
// web-standard MessagePort. Uses jsdom's MessageChannel.
//
// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

import { createRendererPluginPort } from "../pluginPort";

// Only for proving a message was NOT delivered; positive delivery is awaited
// with vi.waitFor, since MessagePort scheduling under load can exceed any
// fixed delay.
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

describe("createRendererPluginPort", () => {
  it("postMessage routes through the wrapped MessagePort", async () => {
    const channel = new MessageChannel();
    const port = createRendererPluginPort(channel.port1);

    const received: unknown[] = [];
    channel.port2.onmessage = (ev) => {
      received.push(ev.data);
    };
    channel.port2.start();

    port.postMessage({ kind: "hello" });
    await vi.waitFor(() => expect(received).toEqual([{ kind: "hello" }]));
  });

  it("starts the port eagerly", async () => {
    const channel = new MessageChannel();
    const received: unknown[] = [];

    // Send before wrapping the port to verify start() flushes the queue.
    channel.port2.postMessage({ kind: "early" });

    const port = createRendererPluginPort(channel.port1);
    port.onMessage((data) => received.push(data));
    await vi.waitFor(() => expect(received).toEqual([{ kind: "early" }]));
  });

  it("onMessage subscribes; dispose unsubscribes", async () => {
    const channel = new MessageChannel();
    const port = createRendererPluginPort(channel.port1);
    const handler = vi.fn();
    const sub = port.onMessage(handler);

    channel.port2.postMessage({ inbound: "x" });
    await vi.waitFor(() =>
      expect(handler).toHaveBeenCalledWith({ inbound: "x" })
    );

    sub.dispose();
    channel.port2.postMessage({ inbound: "y" });
    await tick();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("dispose closes the port and silently drops further posts + inbound", async () => {
    const channel = new MessageChannel();
    const port = createRendererPluginPort(channel.port1);
    const handler = vi.fn();
    port.onMessage(handler);

    port.dispose();
    port.postMessage({ kind: "after-dispose" });

    channel.port2.postMessage({ inbound: "after-dispose" });
    await tick();

    expect(handler).not.toHaveBeenCalled();
  });
});
