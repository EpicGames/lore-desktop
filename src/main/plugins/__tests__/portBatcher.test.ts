// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the producer-side port batcher.
//
// Verifies the calling convention contract:
//   - enqueue(channel, payload) takes a SINGLE application-event object
//     as `payload` — never an array.
//   - Same-tick N enqueues to one channel coalesce into ONE PortMessage
//     with `payloads: [item1, item2, ..., itemN]` (single-level array).
//   - The 1001st item per channel forces a flush before push so the
//     wire never carries more than 1000 payloads in one PortMessage.
//   - Per-channel batching: simultaneous emits to two channels produce
//     two wire messages, one per channel.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPortBatcher } from "../portBatcher";

import type { PluginPort, PortMessage } from "@lore-vcs/desktop-plugins-sdk";

interface RecordedPort {
  port: PluginPort;
  posts: PortMessage[];
}

function recordingPort(): RecordedPort {
  const posts: PortMessage[] = [];
  const port: PluginPort = {
    postMessage(payload) {
      posts.push(payload as PortMessage);
    },
    onMessage() {
      return { dispose: () => {} };
    },
    dispose() {
      // intentionally empty
    },
  };
  return { port, posts };
}

function tick(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

describe("createPortBatcher", () => {
  it("(a) coalesces N same-tick enqueues into ONE PortMessage with payloads.length === N", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    for (let i = 0; i < 100; i++) {
      batcher.enqueue("lore.event", { idx: i });
    }
    await tick();

    expect(posts).toHaveLength(1);
    expect(posts[0].channel).toBe("lore.event");
    expect(posts[0].pluginId).toBe("@urc/x");
    expect(posts[0].payloads).toHaveLength(100);
  });

  it("(b) PortMessage.payloads is single-level — payloads[i] is not an array", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });
    batcher.enqueue("lore.event", { commandId: "c1", event: { tag: 1 } });
    batcher.enqueue("lore.event", { commandId: "c1", event: { tag: 2 } });
    await tick();
    expect(Array.isArray(posts[0].payloads[0])).toBe(false);
    expect(posts[0].payloads[0]).toEqual({
      commandId: "c1",
      event: { tag: 1 },
    });
  });

  it("(c) N=1500 produces 2 messages of 1000 + 500 in emit order", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    for (let i = 0; i < 1500; i++) {
      batcher.enqueue("lore.event", { idx: i });
    }
    await tick();

    expect(posts).toHaveLength(2);
    expect(posts[0].payloads).toHaveLength(1000);
    expect(posts[1].payloads).toHaveLength(500);
    expect((posts[0].payloads[0] as { idx: number }).idx).toBe(0);
    expect((posts[0].payloads[999] as { idx: number }).idx).toBe(999);
    expect((posts[1].payloads[0] as { idx: number }).idx).toBe(1000);
    expect((posts[1].payloads[499] as { idx: number }).idx).toBe(1499);
  });

  it("(d) cross-tick enqueues produce multiple messages", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    batcher.enqueue("lore.event", { tick: 1 });
    await tick();
    batcher.enqueue("lore.event", { tick: 2 });
    await tick();
    batcher.enqueue("lore.event", { tick: 3 });
    await tick();

    expect(posts).toHaveLength(3);
    expect(posts.map((p) => (p.payloads[0] as { tick: number }).tick)).toEqual([
      1, 2, 3,
    ]);
  });

  it("(e) emit order is preserved across the safety-cap split", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    for (let i = 0; i < 1100; i++) {
      batcher.enqueue("lore.event", { idx: i });
    }
    await tick();

    const flat = posts.flatMap((p) =>
      (p.payloads as { idx: number }[]).map((x) => x.idx)
    );
    for (let i = 0; i < 1100; i++) {
      expect(flat[i]).toBe(i);
    }
  });

  it("(f) per-channel batching: simultaneous emits to two channels produce two wire messages", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    batcher.enqueue("lore.event", { kind: "lore" });
    batcher.enqueue("event:fileOpened", { path: "a" });
    batcher.enqueue("lore.event", { kind: "lore2" });
    batcher.enqueue("event:fileOpened", { path: "b" });
    await tick();

    const channels = posts.map((p) => p.channel);
    expect(channels).toContain("lore.event");
    expect(channels).toContain("event:fileOpened");
    expect(posts).toHaveLength(2);

    const lore = posts.find((p) => p.channel === "lore.event")!;
    const events = posts.find((p) => p.channel === "event:fileOpened")!;
    expect(lore.payloads).toHaveLength(2);
    expect(events.payloads).toHaveLength(2);
  });

  it("dispose() drops in-flight pending payloads and ignores subsequent enqueues", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    batcher.enqueue("lore.event", { idx: 1 });
    batcher.dispose();
    await tick();
    expect(posts).toHaveLength(0);

    batcher.enqueue("lore.event", { idx: 2 });
    await tick();
    expect(posts).toHaveLength(0);
  });

  it("custom safetyCap caps batches at the configured size", async () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, {
      pluginId: "@urc/x",
      safetyCap: 3,
    });

    for (let i = 0; i < 7; i++) {
      batcher.enqueue("lore.event", { idx: i });
    }
    await tick();

    expect(posts.map((p) => p.payloads.length)).toEqual([3, 3, 1]);
  });

  it("flushNow() forces an immediate flush of pending payloads (used by lifecycle dispose to drain)", () => {
    const { port, posts } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    batcher.enqueue("lore.event", { idx: 1 });
    batcher.enqueue("lore.event", { idx: 2 });
    batcher.flushNow();
    expect(posts).toHaveLength(1);
    expect(posts[0].payloads).toHaveLength(2);
  });
});

// Observability hooks (gated behind NODE_ENV=development).
describe("createPortBatcher — dev-mode logging + debug surface", () => {
  const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.NODE_ENV = "development";
    delete (globalThis as unknown as { __urcPluginTransport__?: unknown })
      .__urcPluginTransport__;
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    delete (globalThis as unknown as { __urcPluginTransport__?: unknown })
      .__urcPluginTransport__;
    logSpy.mockRestore();
  });

  it("logs once per flush when payloads.length >= 5 (default threshold)", async () => {
    const { port } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    for (let i = 0; i < 50; i++) {
      batcher.enqueue("lore.event", { idx: i });
    }
    await tick();

    const transportLogs = logSpy.mock.calls.filter(
      (args) =>
        typeof args[0] === "string" && args[0].includes("[plugins/transport]")
    );
    expect(transportLogs).toHaveLength(1);
    expect(transportLogs[0][0]).toContain("@urc/x");
    expect(transportLogs[0][0]).toContain("batch of 50");
    expect(transportLogs[0][0]).toContain('channel "lore.event"');
  });

  it("does NOT log when payloads.length < threshold", async () => {
    const { port } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });
    batcher.enqueue("lore.event", { idx: 0 });
    await tick();

    const transportLogs = logSpy.mock.calls.filter(
      (args) =>
        typeof args[0] === "string" && args[0].includes("[plugins/transport]")
    );
    expect(transportLogs).toHaveLength(0);
  });

  it("globalThis.__urcPluginTransport__ tracks per-plugin batch + payload totals", async () => {
    const { port } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });

    for (let i = 0; i < 3; i++) batcher.enqueue("lore.event", { idx: i });
    await tick();
    for (let i = 0; i < 4; i++) batcher.enqueue("event:y", { idx: i });
    await tick();
    for (let i = 0; i < 2; i++) batcher.enqueue("lore.event", { idx: i });
    await tick();

    const surface = globalThis.__urcPluginTransport__!;
    expect(surface).toBeDefined();
    expect(surface.batches["@urc/x"]).toBeDefined();
    expect(surface.batches["@urc/x"].count).toBe(3);
    expect(surface.batches["@urc/x"].totalPayloads).toBe(9);
    expect(surface.batches["@urc/x"].channels["lore.event"].count).toBe(2);
    expect(surface.batches["@urc/x"].channels["lore.event"].total).toBe(5);
    expect(surface.batches["@urc/x"].channels["event:y"].count).toBe(1);
    expect(surface.batches["@urc/x"].channels["event:y"].total).toBe(4);
  });

  it("custom logThreshold overrides the default", async () => {
    const { port } = recordingPort();
    const batcher = createPortBatcher(port, {
      pluginId: "@urc/x",
      logThreshold: 2,
    });
    batcher.enqueue("lore.event", { idx: 0 });
    batcher.enqueue("lore.event", { idx: 1 });
    await tick();

    const transportLogs = logSpy.mock.calls.filter(
      (args) =>
        typeof args[0] === "string" && args[0].includes("[plugins/transport]")
    );
    expect(transportLogs).toHaveLength(1);
  });
});

describe("createPortBatcher — production NODE_ENV: zero observability cost", () => {
  const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.NODE_ENV = "production";
    delete (globalThis as unknown as { __urcPluginTransport__?: unknown })
      .__urcPluginTransport__;
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    delete (globalThis as unknown as { __urcPluginTransport__?: unknown })
      .__urcPluginTransport__;
    logSpy.mockRestore();
  });

  it("globalThis.__urcPluginTransport__ stays undefined and no log lines fire", async () => {
    const { port } = recordingPort();
    const batcher = createPortBatcher(port, { pluginId: "@urc/x" });
    for (let i = 0; i < 100; i++) batcher.enqueue("lore.event", { idx: i });
    await tick();

    expect(globalThis.__urcPluginTransport__).toBeUndefined();
    const transportLogs = logSpy.mock.calls.filter(
      (args) =>
        typeof args[0] === "string" && args[0].includes("[plugins/transport]")
    );
    expect(transportLogs).toHaveLength(0);
  });
});
