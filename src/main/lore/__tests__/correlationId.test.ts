// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// One correlation id per command, minted in main and carried outside
// loreGlobalArgs, so the untrusted-globals strip removes a renderer's value but
// never main's own.

import { EventEmitter } from "node:events";

import { buildLoreGlobalArgs } from "@shared/invoke";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { countUncommittedChanges } from "../../fs/countUncommittedChanges";
import { enforceLoreInvokePolicy } from "../loreInvokePolicy";
import { runInWorker } from "../loreWorkerManager";

import type { InvokeArguments } from "@shared/invoke";
import type { WorkerInbound } from "@shared/loreWorker";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

class FakeChild extends EventEmitter {
  pid = 4242;
  postMessage = vi.fn();
  kill = vi.fn(() => true);
}

const { forkMock, children, loreCallMock } = vi.hoisted(() => {
  const kids: FakeChild[] = [];
  return {
    children: kids,
    forkMock: vi.fn(() => {
      const child = new FakeChild();
      kids.push(child);
      return child;
    }),
    loreCallMock: vi.fn(),
  };
});

vi.mock("electron", () => ({
  utilityProcess: { fork: () => forkMock() },
  app: { getPath: () => "/tmp/logs" },
}));

vi.mock("../../utils/treeKill", () => ({
  treeKill: (child: { kill: () => void }) => child.kill(),
}));

vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@lore-vcs/sdk", () => ({
  lore: {
    logConfigure: vi.fn(),
    repositoryStatus: (...args: unknown[]) => loreCallMock(...args),
  },
}));

function listArgs(over: Partial<InvokeArguments> = {}): InvokeArguments {
  return {
    commandId: "cmd-1",
    loreLibCall: "repositoryList" as InvokeArguments["loreLibCall"],
    loreLibArgs: {},
    repositoryPath: "",
    ...over,
  };
}

function postedInvokes(): Extract<WorkerInbound, { type: "invoke" }>[] {
  return children.flatMap((child) =>
    child.postMessage.mock.calls
      .map(([msg]) => msg as WorkerInbound)
      .filter(
        (msg): msg is Extract<WorkerInbound, { type: "invoke" }> =>
          msg.type === "invoke"
      )
  );
}

beforeEach(() => {
  forkMock.mockClear();
  loreCallMock.mockReset();
  children.length = 0;
});

afterEach(() => {
  // Exit clears the manager's module-level pending/owner state between tests.
  for (const child of children) child.emit("exit", 0);
  children.length = 0;
});

describe("buildLoreGlobalArgs correlation", () => {
  it("removes a renderer-supplied correlationId", () => {
    const globals = buildLoreGlobalArgs(
      listArgs({
        loreGlobalArgs: {
          correlationId: "renderer-forged",
          offline: true,
        } as InvokeArguments["loreGlobalArgs"],
      })
    );

    expect(globals).toEqual({ offline: true, repositoryPath: undefined });
    expect("correlationId" in globals).toBe(false);
  });

  it("sets main's correlationId over a renderer-supplied one", () => {
    const globals = buildLoreGlobalArgs(
      listArgs({
        loreGlobalArgs: {
          correlationId: "renderer-forged",
        } as InvokeArguments["loreGlobalArgs"],
      }),
      "main-id"
    );

    expect(globals.correlationId).toBe("main-id");
  });

  it("adds no correlationId key when none is given", () => {
    const globals = buildLoreGlobalArgs(listArgs());

    expect(Object.keys(globals)).not.toContain("correlationId");
  });
});

describe("worker correlation", () => {
  it("posts a UUID v4 correlationId with each invoke", () => {
    void runInWorker(listArgs(), vi.fn());

    const [invoke] = postedInvokes();
    expect(invoke.correlationId).toMatch(UUID_V4);
    expect(invoke.args).toEqual(listArgs());
  });

  it("mints a different id per command", () => {
    void runInWorker(listArgs({ commandId: "a" }), vi.fn());
    void runInWorker(listArgs({ commandId: "b" }), vi.fn());

    const [first, second] = postedInvokes();
    expect(first.correlationId).toMatch(UUID_V4);
    expect(second.correlationId).toMatch(UUID_V4);
    expect(first.correlationId).not.toBe(second.correlationId);
  });

  it("passes an explicit id through unchanged", () => {
    void runInWorker(listArgs(), vi.fn(), "explicit-id");

    expect(postedInvokes()[0].correlationId).toBe("explicit-id");
  });

  it("hands the posted id to the SDK globals inside the worker", async () => {
    let listener: ((e: { data: WorkerInbound }) => void) | undefined;
    Object.defineProperty(process, "parentPort", {
      value: {
        postMessage: vi.fn(),
        on: (_event: string, cb: typeof listener) => {
          listener = cb;
        },
      },
      configurable: true,
    });
    loreCallMock.mockReturnValue({
      asyncIter: async function* () {
        yield* [];
      },
    });
    vi.resetModules();
    await import("../loreWorker");

    listener?.({
      data: {
        type: "invoke",
        correlationId: "11111111-2222-4333-8444-555555555555",
        args: {
          commandId: "cmd-1",
          loreLibCall: "repositoryStatus",
          loreLibArgs: {},
          repositoryPath: "/repo",
          loreGlobalArgs: {
            correlationId: "renderer-forged",
          } as InvokeArguments["loreGlobalArgs"],
        },
      },
    });

    await vi.waitFor(() => expect(loreCallMock).toHaveBeenCalledTimes(1));
    expect(loreCallMock.mock.calls[0][0]).toEqual({
      correlationId: "11111111-2222-4333-8444-555555555555",
      repositoryPath: "/repo",
    });
  });
});

describe("policy strip", () => {
  it("drops a renderer-supplied correlationId", async () => {
    const policed = await enforceLoreInvokePolicy(
      listArgs({
        loreGlobalArgs: {
          correlationId: "renderer-forged",
          offline: true,
        } as InvokeArguments["loreGlobalArgs"],
      }),
      "",
      async () => false
    );

    expect(policed.loreGlobalArgs).toEqual({ offline: true });
  });
});

describe("countUncommittedChanges correlation", () => {
  it("runs its scan under a fresh UUID v4", () => {
    void countUncommittedChanges("/repos/game");

    const [invoke] = postedInvokes();
    expect(invoke.args.loreLibCall).toBe("repositoryStatus");
    expect(invoke.correlationId).toMatch(UUID_V4);
  });
});
