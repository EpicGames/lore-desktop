// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for cross-plugin command routing (callForeignCommand pipeline).
// Covers the locked check order (gate → existence → errored → no-backend →
// wake → command lookup → run), ctx.caller threading, cancellation semantics,
// and the bridge tier-3 path.

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PluginChannelEnvelope } from "@shared/pluginChannel";
import type { AccessGate } from "@shared/plugins/accessGate";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

vi.mock("../runMainDomainCommand", () => ({
  findMainDomainCommand: vi.fn(() => null),
  runMainDomainCommand: vi.fn(),
}));

const { attachPluginChannel } = await import("../pluginChannel");
const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");

type IpcHandler = (event: unknown, ...args: unknown[]) => void;

function makeIpcMain(): Electron.IpcMain & {
  listeners: Record<string, IpcHandler[]>;
  fire(channel: string, ...args: unknown[]): void;
} {
  const listeners: Record<string, IpcHandler[]> = Object.create(null);
  return {
    on: vi.fn((channel: string, handler: IpcHandler) => {
      (listeners[channel] ??= []).push(handler);
      return { on: vi.fn(), off: vi.fn() } as unknown;
    }),
    off: vi.fn((channel: string, handler: IpcHandler) => {
      const arr = listeners[channel];
      if (arr) {
        const idx = arr.indexOf(handler);
        if (idx >= 0) arr.splice(idx, 1);
      }
    }),
    handle: vi.fn(),
    handleOnce: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
    listeners,
    fire(channel: string, ...args: unknown[]) {
      const handlers = listeners[channel];
      if (!handlers) return;
      for (const h of handlers) {
        h({} as Electron.IpcMainEvent, ...args);
      }
    },
  } as unknown as Electron.IpcMain & {
    listeners: Record<string, IpcHandler[]>;
    fire(channel: string, ...args: unknown[]): void;
  };
}

// Scoped npm ids for most tests (matches real plugin ids like @urc/hello).
const CALLER = "@test/caller";
const TARGET = "@test/target";

// Unscoped ids kept for existing tests that were written before scoped-id
// support was fixed. New tests use scoped ids directly.
const CALLER_UNSCOPED = "test-caller";
const TARGET_UNSCOPED = "test-target";

interface SetupOpts {
  callerId?: string;
  targetId?: string;
  callerAccess?: readonly string[];
  targetInfo?: { exists: boolean; errored: boolean; hasBackend: boolean };
  wakeResult?: boolean;
  wakeDeferred?: { promise: Promise<boolean>; resolve: (v: boolean) => void };
}

function setup(opts: SetupOpts = {}) {
  const callerId = opts.callerId ?? CALLER;
  const targetId = opts.targetId ?? TARGET;
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();

  const callerGate = makeGate(
    { pluginId: callerId, grants: parseAccess(opts.callerAccess ?? []) },
    { onDenial: () => {} }
  );
  const targetGate = makeGate(
    { pluginId: targetId, grants: parseAccess([]) },
    { onDenial: () => {} }
  );

  const gates: Record<string, AccessGate> = Object.create(null);
  gates[callerId] = callerGate;
  gates[targetId] = targetGate;

  const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);

  const defaultTargetInfo = {
    exists: true,
    errored: false,
    hasBackend: true,
  };
  const targetInfo = opts.targetInfo ?? defaultTargetInfo;

  const getTargetInfo = vi.fn((pluginId: string) => {
    if (pluginId === targetId) return targetInfo;
    return { exists: false, errored: false, hasBackend: false };
  });

  const wakePlugin = vi.fn((pluginId: string): Promise<boolean> => {
    if (opts.wakeDeferred && pluginId === targetId) {
      return opts.wakeDeferred.promise;
    }
    if (pluginId === targetId) {
      return Promise.resolve(opts.wakeResult ?? true);
    }
    return Promise.resolve(false);
  });

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase: () => "active",
    wakePlugin,
    getTargetInfo,
  });

  const callerHandle = channel.createChannelForPlugin(callerId);
  const targetHandle = channel.createChannelForPlugin(targetId);

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  return {
    callerId,
    targetId,
    ipcMain,
    broadcast,
    getGate,
    wakePlugin,
    getTargetInfo,
    channel,
    callerHandle,
    targetHandle,
    fireInbound,
  };
}

// Captures the last ctx.caller seen by a command impl.
function makeTrackingCommand(returnValue: unknown = "ok") {
  let lastCaller: string | undefined;
  const impl = vi.fn(
    (_args: unknown, ctx: { signal: AbortSignal; caller?: string }) => {
      lastCaller = ctx.caller;
      return returnValue;
    }
  );
  return {
    impl,
    get lastCaller() {
      return lastCaller;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("cross-plugin commands — renderer-origin (onInbound foreign branch)", () => {
  it("1. granted foreign call delivers frames to caller renderer; ctx.caller === caller id", async () => {
    const cmd = makeTrackingCommand("hello-from-target");
    const { broadcast, targetHandle, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/greet`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/greet`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c1",
        key: `plugin:${TARGET}/greet`,
        args: { name: "world" },
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "c1",
            value: "hello-from-target",
          }),
        })
      );
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-complete",
            callId: "c1",
          }),
        })
      );
    });

    expect(cmd.lastCaller).toBe(CALLER);

    // Frames must NOT be sent to the target's renderer
    const targetFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === TARGET &&
        ((c[1] as PluginChannelEnvelope).message.kind === "call-next" ||
          (c[1] as PluginChannelEnvelope).message.kind === "call-complete" ||
          (c[1] as PluginChannelEnvelope).message.kind === "call-error")
    );
    expect(targetFrames).toHaveLength(0);
  });

  it("2. granted via call:plugin:target/* wildcard (unscoped)", async () => {
    const cmd = makeTrackingCommand("wildcard-ok");
    const { broadcast, targetHandle, fireInbound, callerId, targetId } = setup({
      callerId: CALLER_UNSCOPED,
      targetId: TARGET_UNSCOPED,
      callerAccess: [`call:plugin:${TARGET_UNSCOPED}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${targetId}/anything`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: callerId,
      message: {
        kind: "call",
        callId: "c2",
        key: `plugin:${targetId}/anything`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: callerId,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "c2",
            value: "wildcard-ok",
          }),
        })
      );
    });
  });

  it("3. ungranted foreign call → call-error naming the missing grant; target NOT woken", async () => {
    const { broadcast, wakePlugin, fireInbound } = setup({
      callerAccess: [],
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c3",
        key: `plugin:${TARGET}/secret`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c3",
            error: expect.stringContaining("denied"),
          }),
        })
      );
    });

    // Gate is step 1 — wake must not be called
    expect(wakePlugin).not.toHaveBeenCalled();
  });

  it("4. wake path: dormant target → wakePlugin invoked, domains registered during wake → command runs", async () => {
    const cmd = makeTrackingCommand("woke-result");
    const { broadcast, targetHandle, wakePlugin, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/lazy`],
      wakeResult: true,
    });

    // Simulate activation: wakePlugin registers the domain
    wakePlugin.mockImplementation(async (pluginId: string) => {
      if (pluginId === TARGET) {
        targetHandle.registerDomain({
          commands: { [`plugin:${TARGET}/lazy`]: cmd.impl },
          $source: "plugin",
        });
        return true;
      }
      return false;
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c4",
        key: `plugin:${TARGET}/lazy`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "c4",
            value: "woke-result",
          }),
        })
      );
    });

    expect(wakePlugin).toHaveBeenCalledWith(TARGET);
  });

  it("5. errored target → rejected without waking", async () => {
    const { broadcast, wakePlugin, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/cmd`],
      targetInfo: { exists: true, errored: true, hasBackend: true },
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c5",
        key: `plugin:${TARGET}/cmd`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c5",
            error: expect.stringContaining("errored"),
          }),
        })
      );
    });

    expect(wakePlugin).not.toHaveBeenCalled();
  });

  it("6. no-backend target → rejected without waking", async () => {
    const { broadcast, wakePlugin, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/cmd`],
      targetInfo: { exists: true, errored: false, hasBackend: false },
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c6",
        key: `plugin:${TARGET}/cmd`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c6",
            error: expect.stringContaining("no backend"),
          }),
        })
      );
    });

    expect(wakePlugin).not.toHaveBeenCalled();
  });

  it("7. unknown target → rejected without waking", async () => {
    const UNKNOWN = "@test/ghost";
    const { broadcast, wakePlugin, fireInbound } = setup({
      callerAccess: [`call:plugin:${UNKNOWN}/cmd`],
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c7",
        key: `plugin:${UNKNOWN}/cmd`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c7",
            error: expect.stringContaining("unknown plugin"),
          }),
        })
      );
    });

    expect(wakePlugin).not.toHaveBeenCalled();
  });

  it("8. activation failure (wakePlugin → false) → call-error 'activation failed'", async () => {
    const { broadcast, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/cmd`],
      wakeResult: false,
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c8",
        key: `plugin:${TARGET}/cmd`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c8",
            error: expect.stringContaining("activation failed"),
          }),
        })
      );
    });
  });

  it("9. unregistered command post-wake → 'unknown command' error", async () => {
    const { broadcast, targetHandle, wakePlugin, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/missing`],
      wakeResult: true,
    });

    // Wake succeeds but registers a DIFFERENT command than the one requested
    wakePlugin.mockImplementation(async (pluginId: string) => {
      if (pluginId === TARGET) {
        targetHandle.registerDomain({
          commands: { [`plugin:${TARGET}/other`]: () => "other" },
          $source: "plugin",
        });
        return true;
      }
      return false;
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c9",
        key: `plugin:${TARGET}/missing`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "c9",
            error: expect.stringContaining("unknown command"),
          }),
        })
      );
    });
  });

  it("10. stream cancel mid-wake → wake completes, command never dispatched, no frames after cancel", async () => {
    let resolveWake!: (v: boolean) => void;
    const wakePromise = new Promise<boolean>((r) => {
      resolveWake = r;
    });

    const cmd = makeTrackingCommand("should-not-appear");
    const { broadcast, targetHandle, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/slow`],
      wakeDeferred: { promise: wakePromise, resolve: resolveWake },
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "c10",
        key: `plugin:${TARGET}/slow`,
        args: null,
      },
    });

    // Cancel while wake is pending
    fireInbound({
      pluginId: CALLER,
      message: { kind: "call-cancel", callId: "c10" },
    });

    // Resolve wake — activation completes but command must NOT run
    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/slow`]: cmd.impl },
      $source: "plugin",
    });
    resolveWake(true);

    await new Promise((r) => setTimeout(r, 50));

    expect(cmd.impl).not.toHaveBeenCalled();

    const postCancelFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === CALLER &&
        ((c[1] as PluginChannelEnvelope).message as { callId?: string })
          .callId === "c10" &&
        ((c[1] as PluginChannelEnvelope).message.kind === "call-next" ||
          (c[1] as PluginChannelEnvelope).message.kind === "call-complete")
    );
    expect(postCancelFrames).toHaveLength(0);
  });

  it("11. concurrent calls to same dormant target share one activation", async () => {
    let resolveWake!: (v: boolean) => void;
    const wakePromise = new Promise<boolean>((r) => {
      resolveWake = r;
    });

    const cmd1 = makeTrackingCommand("result-1");
    const cmd2 = makeTrackingCommand("result-2");

    // Unscoped ids for wildcard grant
    const ipcMain = makeIpcMain();
    const broadcast = vi.fn();
    const callerGate = makeGate(
      {
        pluginId: CALLER_UNSCOPED,
        grants: parseAccess([`call:plugin:${TARGET_UNSCOPED}/*`]),
      },
      { onDenial: () => {} }
    );
    const targetGate = makeGate(
      { pluginId: TARGET_UNSCOPED, grants: parseAccess([]) },
      { onDenial: () => {} }
    );
    const gates: Record<string, AccessGate> = Object.create(null);
    gates[CALLER_UNSCOPED] = callerGate;
    gates[TARGET_UNSCOPED] = targetGate;
    const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);
    const getTargetInfo = vi.fn((pluginId: string) => {
      if (pluginId === TARGET_UNSCOPED) {
        return { exists: true, errored: false, hasBackend: true };
      }
      return { exists: false, errored: false, hasBackend: false };
    });

    const wakePlugin = vi.fn((_pluginId: string) => wakePromise);

    const channel = attachPluginChannel({
      ipcMain,
      broadcast,
      getGate,
      getPhase: () => "active",
      wakePlugin,
      getTargetInfo,
    });

    channel.createChannelForPlugin(CALLER_UNSCOPED);
    const targetHandle = channel.createChannelForPlugin(TARGET_UNSCOPED);

    // Fire two concurrent calls to the dormant target
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, {
      pluginId: CALLER_UNSCOPED,
      message: {
        kind: "call",
        callId: "cc1",
        key: `plugin:${TARGET_UNSCOPED}/cmd1`,
        args: null,
      },
    } satisfies PluginChannelEnvelope);

    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, {
      pluginId: CALLER_UNSCOPED,
      message: {
        kind: "call",
        callId: "cc2",
        key: `plugin:${TARGET_UNSCOPED}/cmd2`,
        args: null,
      },
    } satisfies PluginChannelEnvelope);

    // The channel does not dedupe: each call wakes. wakePlugin is stubbed
    // here, so the runtime's coalescing onto one activation is covered in
    // activationLifecycle.integration.test.ts, not by this test.
    expect(wakePlugin).toHaveBeenCalledTimes(2);

    // Register domains and resolve the shared wake promise
    targetHandle.registerDomain({
      commands: {
        [`plugin:${TARGET_UNSCOPED}/cmd1`]: cmd1.impl,
        [`plugin:${TARGET_UNSCOPED}/cmd2`]: cmd2.impl,
      },
      $source: "plugin",
    });
    resolveWake(true);

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER_UNSCOPED,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "cc1",
            value: "result-1",
          }),
        })
      );
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER_UNSCOPED,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "cc2",
            value: "result-2",
          }),
        })
      );
    });
  });
});

describe("cross-plugin commands — bridge tier-3 (main-tier caller)", () => {
  it("12. main-tier caller with grant → routed; without grant → GrantDenied to cbs.error", async () => {
    const cmd = makeTrackingCommand("bridge-result");
    const { callerHandle, targetHandle } = setup({
      callerAccess: [`call:plugin:${TARGET}/bridgeCmd`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/bridgeCmd`]: cmd.impl },
      $source: "plugin",
    });

    // Granted call via the handle's callForeignCommand
    const nextValues: unknown[] = [];
    let errorSeen: Error | null = null;
    let completeSeen = false;

    callerHandle.callForeignCommand(
      `plugin:${TARGET}/bridgeCmd`,
      { x: 1 },
      {
        next(v) {
          nextValues.push(v);
        },
        error(e) {
          errorSeen = e;
        },
        complete() {
          completeSeen = true;
        },
      }
    );

    await vi.waitFor(() => {
      expect(completeSeen).toBe(true);
    });

    expect(nextValues).toEqual(["bridge-result"]);
    expect(errorSeen).toBeNull();
    expect(cmd.lastCaller).toBe(CALLER);

    // Ungranted call — should get GrantDenied
    let ungrantedError: Error | null = null;
    callerHandle.callForeignCommand(`plugin:${TARGET}/secret`, null, {
      error(e) {
        ungrantedError = e;
      },
    });

    // Gate check is synchronous — error is immediate
    expect(ungrantedError).not.toBeNull();
    expect(ungrantedError!.message).toMatch(/denied|GrantDenied/i);
  });
});

describe("cross-plugin commands — scoped npm ids end-to-end", () => {
  it("scoped caller → scoped target with call:plugin:@test/target/* wildcard grant", async () => {
    const cmd = makeTrackingCommand("scoped-wildcard-ok");
    const { broadcast, targetHandle, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/scopedCmd`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "scoped1",
        key: `plugin:${TARGET}/scopedCmd`,
        args: { scoped: true },
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "scoped1",
            value: "scoped-wildcard-ok",
          }),
        })
      );
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-complete",
            callId: "scoped1",
          }),
        })
      );
    });

    expect(cmd.lastCaller).toBe(CALLER);
  });
});

describe("cross-plugin commands — ctx.caller on own calls", () => {
  it("own-backend call via executeCall passes own pluginId as ctx.caller", async () => {
    const cmd = makeTrackingCommand("own-result");
    const { targetHandle, fireInbound, broadcast } = setup();

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/selfCmd`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: TARGET,
      message: {
        kind: "call",
        callId: "own1",
        key: `plugin:${TARGET}/selfCmd`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: TARGET,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "own1",
            value: "own-result",
          }),
        })
      );
    });

    expect(cmd.lastCaller).toBe(TARGET);
  });

  it("own-backend call via callOwnCommand passes own pluginId as ctx.caller", async () => {
    const cmd = makeTrackingCommand("own-handle-result");
    const { callerHandle } = setup();

    callerHandle.registerDomain({
      commands: { [`plugin:${CALLER}/myCmd`]: cmd.impl },
      $source: "plugin",
    });

    let result: unknown;
    let completeSeen = false;
    callerHandle.callOwnCommand(`plugin:${CALLER}/myCmd`, null, {
      next(v) {
        result = v;
      },
      complete() {
        completeSeen = true;
      },
    });

    await vi.waitFor(() => {
      expect(completeSeen).toBe(true);
    });

    expect(result).toBe("own-handle-result");
    expect(cmd.lastCaller).toBe(CALLER);
  });
});

describe("cross-plugin commands — target deactivation mid-flight", () => {
  // Controllable async-iterable command: yields items on demand and exposes
  // the AbortSignal so tests can assert it fired on deactivation.
  function makeStreamingCommand() {
    let yieldNext!: (value: unknown) => void;
    let finish!: () => void;
    let signalAborted = false;

    const impl = vi.fn(
      (
        _args: unknown,
        ctx: { signal: AbortSignal; caller?: string }
      ): AsyncIterable<unknown> => {
        ctx.signal.addEventListener("abort", () => {
          signalAborted = true;
        });
        return {
          [Symbol.asyncIterator]() {
            return {
              next() {
                return new Promise<IteratorResult<unknown>>((resolve) => {
                  yieldNext = (value: unknown) =>
                    resolve({ value, done: false });
                  finish = () => resolve({ value: undefined, done: true });
                });
              },
            };
          },
        };
      }
    );

    return {
      impl,
      yield(value: unknown) {
        yieldNext(value);
      },
      finish() {
        finish();
      },
      get signalAborted() {
        return signalAborted;
      },
    };
  }

  it("target deactivated mid-stream: caller gets call-error, no further frames, signal aborted", async () => {
    const cmd = makeStreamingCommand();
    const { broadcast, targetHandle, channel, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/stream`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "deact1",
        key: `plugin:${TARGET}/stream`,
        args: null,
      },
    });

    // Wait for the command to start running
    await vi.waitFor(() => {
      expect(cmd.impl).toHaveBeenCalled();
    });

    // Yield one item to prove streaming works
    cmd.yield("item-1");
    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-next",
            callId: "deact1",
            value: "item-1",
          }),
        })
      );
    });

    broadcast.mockClear();

    // Deactivate the TARGET plugin mid-stream
    channel.notifyInflight(TARGET);
    channel.notifySubscribersEnd(TARGET);
    channel.disposePlugin(TARGET);

    // (a) Caller receives a terminal call-error mentioning deactivation
    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-error",
            callId: "deact1",
            error: expect.stringContaining("deactivated"),
          }),
        })
      );
    });

    // (b) No further next/complete frames after the error
    const postErrorFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === CALLER &&
        ((c[1] as PluginChannelEnvelope).message as { callId?: string })
          .callId === "deact1" &&
        ((c[1] as PluginChannelEnvelope).message.kind === "call-next" ||
          (c[1] as PluginChannelEnvelope).message.kind === "call-complete")
    );
    expect(postErrorFrames).toHaveLength(0);

    // (c) The impl's AbortSignal fired
    expect(cmd.signalAborted).toBe(true);
  });

  it("no leak on normal completion: dispose target after call finishes — no error frame", async () => {
    const cmd = makeStreamingCommand();
    const { broadcast, targetHandle, channel, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/stream`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "noleak1",
        key: `plugin:${TARGET}/stream`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(cmd.impl).toHaveBeenCalled();
    });

    // Complete the stream normally
    cmd.finish();

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: CALLER,
          message: expect.objectContaining({
            kind: "call-complete",
            callId: "noleak1",
          }),
        })
      );
    });

    broadcast.mockClear();

    // Dispose the target AFTER the call completed — no error frame should fire
    channel.notifyInflight(TARGET);
    channel.notifySubscribersEnd(TARGET);
    channel.disposePlugin(TARGET);

    await new Promise((r) => setTimeout(r, 50));

    const errorFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === CALLER &&
        ((c[1] as PluginChannelEnvelope).message as { callId?: string })
          .callId === "noleak1" &&
        (c[1] as PluginChannelEnvelope).message.kind === "call-error"
    );
    expect(errorFrames).toHaveLength(0);
  });

  it("caller cancel cleans target index: dispose target after cancel — no duplicate error", async () => {
    const cmd = makeStreamingCommand();
    const { broadcast, targetHandle, channel, fireInbound } = setup({
      callerAccess: [`call:plugin:${TARGET}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/stream`]: cmd.impl },
      $source: "plugin",
    });

    fireInbound({
      pluginId: CALLER,
      message: {
        kind: "call",
        callId: "cancel1",
        key: `plugin:${TARGET}/stream`,
        args: null,
      },
    });

    await vi.waitFor(() => {
      expect(cmd.impl).toHaveBeenCalled();
    });

    // Caller cancels mid-stream
    fireInbound({
      pluginId: CALLER,
      message: { kind: "call-cancel", callId: "cancel1" },
    });

    await new Promise((r) => setTimeout(r, 20));
    broadcast.mockClear();

    // Dispose the target — should NOT produce a duplicate error frame
    channel.notifyInflight(TARGET);
    channel.notifySubscribersEnd(TARGET);
    channel.disposePlugin(TARGET);

    await new Promise((r) => setTimeout(r, 50));

    const errorFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === CALLER &&
        ((c[1] as PluginChannelEnvelope).message as { callId?: string })
          .callId === "cancel1" &&
        (c[1] as PluginChannelEnvelope).message.kind === "call-error"
    );
    expect(errorFrames).toHaveLength(0);
  });

  it("bridge-path: target deactivated mid-stream — cbs.error receives deactivation error", async () => {
    const cmd = makeStreamingCommand();
    const { callerHandle, targetHandle, channel } = setup({
      callerAccess: [`call:plugin:${TARGET}/*`],
    });

    targetHandle.registerDomain({
      commands: { [`plugin:${TARGET}/bridgeStream`]: cmd.impl },
      $source: "plugin",
    });

    const nextValues: unknown[] = [];
    let errorSeen: Error | null = null;
    let completeSeen = false;

    callerHandle.callForeignCommand(`plugin:${TARGET}/bridgeStream`, null, {
      next(v) {
        nextValues.push(v);
      },
      error(e) {
        errorSeen = e;
      },
      complete() {
        completeSeen = true;
      },
    });

    await vi.waitFor(() => {
      expect(cmd.impl).toHaveBeenCalled();
    });

    // Yield one item
    cmd.yield("bridge-item");
    await vi.waitFor(() => {
      expect(nextValues).toContain("bridge-item");
    });

    // Deactivate the target
    channel.notifyInflight(TARGET);
    channel.notifySubscribersEnd(TARGET);
    channel.disposePlugin(TARGET);

    await vi.waitFor(() => {
      expect(errorSeen).not.toBeNull();
    });

    expect(errorSeen!.message).toMatch(/deactivated/);
    expect(completeSeen).toBe(false);
    expect(cmd.signalAborted).toBe(true);
  });
});
