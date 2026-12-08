// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  initObservabilityRecordIPC,
  shutdownObservabilityRecordIPC,
} from "../recordIPC";

type Listener = (event: unknown, payload: unknown) => void;

function fakeSender(id: number) {
  const destroyed: Array<() => void> = [];
  return {
    id,
    once: vi.fn((name: string, cb: () => void) => {
      if (name === "destroyed") destroyed.push(cb);
    }),
    destroy: () => destroyed.forEach((cb) => cb()),
  };
}

function setup(opts: { capacity?: number; refillPerSecond?: number } = {}) {
  let listener: Listener | undefined;
  const ipcMain = {
    on: vi.fn((channel: string, l: Listener) => {
      if (channel === ipcEvent.OBSERVABILITY_RECORD) listener = l;
      return ipcMain;
    }),
    removeListener: vi.fn(() => ipcMain),
  };
  const handlers = {
    onCommandHandled: vi.fn(),
    onRepositoryContext: vi.fn(),
  };
  const log = { warn: vi.fn() };
  let clock = 1_000;
  initObservabilityRecordIPC(
    ipcMain as unknown as Parameters<typeof initObservabilityRecordIPC>[0],
    handlers,
    { now: () => clock, log, ...opts }
  );
  const sender = fakeSender(1);
  const send = (
    payload: unknown,
    from: ReturnType<typeof fakeSender> = sender
  ) => listener?.({ sender: from }, payload);
  return {
    ipcMain,
    handlers,
    log,
    send,
    sender,
    advance: (ms: number) => {
      clock += ms;
    },
    listener: () => listener,
  };
}

afterEach(() => {
  shutdownObservabilityRecordIPC();
});

describe("record channel", () => {
  it("delivers a valid commandHandled payload", () => {
    const t = setup();
    t.send({
      kind: "commandHandled",
      commandId: "01HXYZ_a-b",
      handledAt: 12.5,
    });
    expect(t.handlers.onCommandHandled).toHaveBeenCalledWith(
      "01HXYZ_a-b",
      12.5
    );
  });

  it("delivers valid repositoryContext fields and ignores extra keys", () => {
    const t = setup();
    t.send({
      kind: "repositoryContext",
      fileCount: 10,
      headRevision: 0,
      branchCount: 3,
      root: "/etc",
    });
    expect(t.handlers.onRepositoryContext).toHaveBeenCalledWith({
      fileCount: 10,
      headRevision: 0,
      branchCount: 3,
    });
  });

  it("keeps the valid repositoryContext fields and drops the invalid ones", () => {
    const t = setup();
    t.send({ kind: "repositoryContext", fileCount: 5, branchCount: -1 });
    expect(t.handlers.onRepositoryContext).toHaveBeenCalledWith({
      fileCount: 5,
    });
  });

  it.each([
    ["an unknown kind", { kind: "other", commandId: "a", handledAt: 1 }],
    ["a missing commandId", { kind: "commandHandled", handledAt: 1 }],
    ["a missing handledAt", { kind: "commandHandled", commandId: "a" }],
    [
      "a non-finite handledAt",
      { kind: "commandHandled", commandId: "a", handledAt: Infinity },
    ],
    [
      "a NaN handledAt",
      { kind: "commandHandled", commandId: "a", handledAt: NaN },
    ],
    [
      "a string handledAt",
      { kind: "commandHandled", commandId: "a", handledAt: "1" },
    ],
    [
      "an empty commandId",
      { kind: "commandHandled", commandId: "", handledAt: 1 },
    ],
    [
      "a too-long commandId",
      { kind: "commandHandled", commandId: "a".repeat(65), handledAt: 1 },
    ],
    [
      "a commandId with bad characters",
      { kind: "commandHandled", commandId: "../x", handledAt: 1 },
    ],
    ["a repositoryContext with no valid fields", { kind: "repositoryContext" }],
    [
      "a non-integer count",
      { kind: "repositoryContext", fileCount: 1.5, branchCount: "2" },
    ],
    ["a count over the cap", { kind: "repositoryContext", fileCount: 1e9 + 1 }],
    ["an array", [{ kind: "commandHandled", commandId: "a", handledAt: 1 }]],
    ["null", null],
    ["undefined", undefined],
    ["a huge string", "x".repeat(1_000_000)],
    ["a number", 42],
  ])("drops %s without throwing", (_label, payload) => {
    const t = setup();
    expect(() => t.send(payload)).not.toThrow();
    expect(t.handlers.onCommandHandled).not.toHaveBeenCalled();
    expect(t.handlers.onRepositoryContext).not.toHaveBeenCalled();
    expect(t.log.warn).toHaveBeenCalledTimes(1);
  });

  it("accepts a commandId of exactly 64 characters", () => {
    const t = setup();
    t.send({ kind: "commandHandled", commandId: "a".repeat(64), handledAt: 1 });
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(1);
  });

  it("does not throw for an event without a sender", () => {
    const t = setup();
    expect(() =>
      t.listener()?.(undefined, {
        kind: "commandHandled",
        commandId: "a",
        handledAt: 1,
      })
    ).not.toThrow();
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(1);
  });

  it("drops payloads past capacity and refills over time", () => {
    const t = setup({ capacity: 3, refillPerSecond: 2 });
    const payload = { kind: "commandHandled", commandId: "a", handledAt: 1 };
    for (let i = 0; i < 5; i++) t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(3);
    expect(t.log.warn).toHaveBeenCalledTimes(1);
    expect(String(t.log.warn.mock.calls[0][0])).toContain("rate limited");

    t.advance(500);
    t.send(payload);
    t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(4);

    t.advance(10_000);
    for (let i = 0; i < 5; i++) t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(7);
  });

  it("uses the default capacity of 300", () => {
    const t = setup();
    const payload = { kind: "commandHandled", commandId: "a", handledAt: 1 };
    for (let i = 0; i < 301; i++) t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(300);
  });

  it("limits each sender independently", () => {
    const t = setup({ capacity: 2, refillPerSecond: 1 });
    const other = fakeSender(2);
    const payload = { kind: "commandHandled", commandId: "a", handledAt: 1 };
    for (let i = 0; i < 4; i++) t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(2);
    t.send(payload, other);
    t.send(payload, other);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(4);
  });

  it("forgets a sender's state when it is destroyed", () => {
    const t = setup({ capacity: 1, refillPerSecond: 0 });
    const payload = { kind: "commandHandled", commandId: "a", handledAt: 1 };
    t.send(payload);
    t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(1);
    expect(t.sender.once).toHaveBeenCalledWith(
      "destroyed",
      expect.any(Function)
    );
    t.sender.destroy();
    t.send(payload);
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(2);
  });

  it("tolerates a sender whose once throws", () => {
    const t = setup();
    const sender = {
      id: 7,
      once: () => {
        throw new Error("gone");
      },
    };
    expect(() =>
      t.listener()?.(
        { sender },
        { kind: "commandHandled", commandId: "a", handledAt: 1 }
      )
    ).not.toThrow();
    expect(t.handlers.onCommandHandled).toHaveBeenCalledTimes(1);
  });

  it("contains a handler that throws", () => {
    const t = setup();
    t.handlers.onCommandHandled.mockImplementation(() => {
      throw new Error("boom");
    });
    t.handlers.onRepositoryContext.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() =>
      t.send({ kind: "commandHandled", commandId: "a", handledAt: 1 })
    ).not.toThrow();
    expect(() =>
      t.send({ kind: "repositoryContext", fileCount: 1 })
    ).not.toThrow();
    expect(t.log.warn).toHaveBeenCalled();
  });

  it("warns at most once per sender per 60 s, with no payload contents", () => {
    const t = setup();
    const secret = "/Users/someone/secret-project";
    t.send({ kind: "commandHandled", commandId: secret, handledAt: 1 });
    t.send({ kind: secret });
    t.send(secret);
    expect(t.log.warn).toHaveBeenCalledTimes(1);

    t.advance(60_000);
    t.send({ kind: "repositoryContext", note: secret });
    expect(t.log.warn).toHaveBeenCalledTimes(2);

    t.send({ kind: "x" }, fakeSender(9));
    expect(t.log.warn).toHaveBeenCalledTimes(3);

    const logged = JSON.stringify(t.log.warn.mock.calls);
    expect(logged).not.toContain("secret");
    expect(logged).not.toContain("someone");
  });

  it("registers on the record channel and shutdown removes the listener", () => {
    const t = setup();
    const listener = t.listener();
    expect(t.ipcMain.on).toHaveBeenCalledWith(
      ipcEvent.OBSERVABILITY_RECORD,
      listener
    );
    shutdownObservabilityRecordIPC();
    expect(t.ipcMain.removeListener).toHaveBeenCalledWith(
      ipcEvent.OBSERVABILITY_RECORD,
      listener
    );
    shutdownObservabilityRecordIPC();
    expect(t.ipcMain.removeListener).toHaveBeenCalledTimes(1);
  });
});
