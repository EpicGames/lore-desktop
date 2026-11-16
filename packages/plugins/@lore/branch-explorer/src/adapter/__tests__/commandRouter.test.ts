// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createCommandRouter } from "../commandRouter";

// commandRouter — table-driven dispatch from command names (LoreCommands
// values) to per-command handlers. Unknown commands log-and-drop (no throw):
// the visualizer's IIpcProvider.send is fire-and-forget, so a sync throw
// would surface as an unhandled error in its command chain.

describe("createCommandRouter", () => {
  function makeLog() {
    return { warn: vi.fn() };
  }

  it("routes a known command to its registered handler", () => {
    const log = makeLog();
    const handlerA = vi.fn();
    const handlerB = vi.fn();
    const router = createCommandRouter({
      handlers: { foo: handlerA, bar: handlerB },
      log,
    });

    router.dispatch("cmd-1", "foo", { x: 1 });

    expect(handlerA).toHaveBeenCalledTimes(1);
    expect(handlerA).toHaveBeenCalledWith("cmd-1", { x: 1 });
    expect(handlerB).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("logs an unmapped warning and drops when the command name is unknown", () => {
    const log = makeLog();
    const handler = vi.fn();
    const router = createCommandRouter({
      handlers: { foo: handler },
      log,
    });

    router.dispatch("cmd-unmapped", "init", { x: 1 });

    expect(handler).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledTimes(1);
    const message = log.warn.mock.calls[0][0] as string;
    expect(message).toContain("unmapped");
    expect(message).toContain("init");
    expect(message).toContain("cmd-unmapped");
  });

  it("does not throw when a handler throws — handler errors are isolated", () => {
    const log = makeLog();
    const handler = vi.fn(() => {
      throw new Error("boom");
    });
    const router = createCommandRouter({
      handlers: { foo: handler },
      log,
    });

    expect(() => router.dispatch("cmd-1", "foo", {})).not.toThrow();
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls[0][0]).toContain("foo");
    expect(log.warn.mock.calls[0][0]).toContain("boom");
  });

  it("reads the handlers map at dispatch time so late registrations resolve", () => {
    const log = makeLog();
    const handlers: Record<string, ReturnType<typeof vi.fn>> = Object.create(
      null
    );
    const router = createCommandRouter({ handlers, log });

    // Registered after the router was created — dispatch must still find it.
    handlers.late = vi.fn();
    router.dispatch("cmd-late", "late", { y: 2 });

    expect(handlers.late).toHaveBeenCalledWith("cmd-late", { y: 2 });
    expect(log.warn).not.toHaveBeenCalled();
  });
});
