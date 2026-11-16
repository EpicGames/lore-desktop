// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for HostEventForwarder. The forwarder exposes emit(type, payload) +
// shutdown() (plus the internal latch). The latch fires onFirstRepositoryOpen
// exactly once per forwarder instance on the first emit("repository.opened",…)
// call.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EventDispatcher } from "../eventDispatcher";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const { initHostEventForwarder } = await import("../hostEventForwarder");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

interface FakeDispatcher extends EventDispatcher {
  __emitted: Array<{ type: string; payload: unknown }>;
}

function makeFakeDispatcher(): FakeDispatcher {
  const emitted: Array<{ type: string; payload: unknown }> = [];
  return {
    subscribe: vi.fn(),
    emit: vi.fn((type: string, payload: unknown) => {
      emitted.push({ type, payload });
    }),
    disposeAllForPlugin: vi.fn(),
    shutdown: vi.fn(),
    __emitted: emitted,
  } as unknown as FakeDispatcher;
}

beforeEach(() => {
  electronLog.warn.mockClear();
  electronLog.error.mockClear();
  electronLog.info.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("HostEventForwarder.emit", () => {
  it("forwards repository.opened to the dispatcher with the payload unchanged", () => {
    const dispatcher = makeFakeDispatcher();
    const forwarder = initHostEventForwarder({ dispatcher });
    forwarder.emit("repository.opened", { path: "/repo", name: "repo" });
    expect(dispatcher.__emitted).toEqual([
      { type: "repository.opened", payload: { path: "/repo", name: "repo" } },
    ]);
  });

  it("forwards each known event type from the hostEventKeys set", () => {
    const dispatcher = makeFakeDispatcher();
    const forwarder = initHostEventForwarder({ dispatcher });
    forwarder.emit("repository.opened", { path: "/r", name: "r" });
    forwarder.emit("repository.closed", { path: "/r" });
    forwarder.emit("repository.changed", { path: "/r" });
    forwarder.emit("file.opened", { path: "/r/f", name: "f" });
    expect(dispatcher.__emitted.map((e) => e.type)).toEqual([
      "repository.opened",
      "repository.closed",
      "repository.changed",
      "file.opened",
    ]);
  });

  it("logs and ignores unknown event types (defense in depth — TS rejects them at compile time for direct callers)", () => {
    const dispatcher = makeFakeDispatcher();
    const forwarder = initHostEventForwarder({ dispatcher });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    forwarder.emit("repository.reopened" as any, { path: "/r" } as any);
    expect(dispatcher.__emitted.length).toBe(0);
    const warned = electronLog.warn.mock.calls
      .map((c) => c.join(" "))
      .join("\n");
    expect(warned).toMatch(/unknown.*event/i);
  });

  // debug, not warn: host events keep arriving all through quit, so one warn
  // per event made teardown logs unreadable for something expected.
  it("emits while live; logs at debug and skips after shutdown", () => {
    const dispatcher = makeFakeDispatcher();
    const forwarder = initHostEventForwarder({ dispatcher });
    forwarder.shutdown();
    forwarder.emit("file.opened", { path: "/x", name: "x" });
    expect(dispatcher.__emitted.length).toBe(0);
    const debugged = electronLog.debug.mock.calls
      .map((c) => c.join(" "))
      .join("\n");
    expect(debugged).toMatch(/shutdown/i);
    expect(electronLog.warn).not.toHaveBeenCalled();
  });
});

describe("HostEventForwarder.onFirstRepositoryOpen latch", () => {
  it("fires exactly once on the first emit('repository.opened', …)", () => {
    const dispatcher = makeFakeDispatcher();
    const onFirst = vi.fn();
    const forwarder = initHostEventForwarder({
      dispatcher,
      onFirstRepositoryOpen: onFirst,
    });
    forwarder.emit("repository.opened", { path: "/a", name: "a" });
    forwarder.emit("repository.opened", { path: "/b", name: "b" });
    forwarder.emit("repository.opened", { path: "/c", name: "c" });
    expect(onFirst).toHaveBeenCalledTimes(1);
  });

  it("does not fire for other event types", () => {
    const dispatcher = makeFakeDispatcher();
    const onFirst = vi.fn();
    const forwarder = initHostEventForwarder({
      dispatcher,
      onFirstRepositoryOpen: onFirst,
    });
    forwarder.emit("file.opened", { path: "/x", name: "x" });
    forwarder.emit("repository.closed", { path: "/r" });
    forwarder.emit("repository.changed", { path: "/r" });
    expect(onFirst).not.toHaveBeenCalled();
  });

  it("a fresh forwarder instance fires the latch again on its first repository.opened (per-instance state)", () => {
    const dispatcher1 = makeFakeDispatcher();
    const dispatcher2 = makeFakeDispatcher();
    const onFirst1 = vi.fn();
    const onFirst2 = vi.fn();

    const f1 = initHostEventForwarder({
      dispatcher: dispatcher1,
      onFirstRepositoryOpen: onFirst1,
    });
    f1.emit("repository.opened", { path: "/a", name: "a" });
    expect(onFirst1).toHaveBeenCalledTimes(1);

    const f2 = initHostEventForwarder({
      dispatcher: dispatcher2,
      onFirstRepositoryOpen: onFirst2,
    });
    f2.emit("repository.opened", { path: "/b", name: "b" });
    expect(onFirst2).toHaveBeenCalledTimes(1);
  });

  it("logs the deps callback's thrown error without aborting the emit", () => {
    const dispatcher = makeFakeDispatcher();
    const onFirst = vi.fn(() => {
      throw new Error("hook exploded");
    });
    const forwarder = initHostEventForwarder({
      dispatcher,
      onFirstRepositoryOpen: onFirst,
    });
    expect(() =>
      forwarder.emit("repository.opened", { path: "/r", name: "r" })
    ).not.toThrow();
    expect(dispatcher.__emitted.length).toBe(1);
    const errored = electronLog.error.mock.calls
      .map((c) => c.join(" "))
      .join("\n");
    expect(errored).toContain("hook exploded");
  });
});
