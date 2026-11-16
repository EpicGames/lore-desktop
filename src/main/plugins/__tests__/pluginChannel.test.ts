// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for pluginChannel identity validation and lifecycle oracle guards.
// Verifies that messages claiming an unknown/inactive pluginId are dropped
// before reaching any executor, and that messages from active plugins still
// work for all three inbound branches (call, call-cancel, event).
//
// READ THIS BEFORE ADDING A PHASE-GUARD TEST.
//
// pluginChannel.ts now has exactly TWO `acceptsInbound(getPhase(...))` sites,
// and both are reachable:
//
//   onInbound      — the sole IPC entry point for PLUGIN_MESSAGE_TO_MAIN.
//   eventsExt.on   — createChannelForPlugin's foreign-event subscribe, called
//                    synchronously by a MAIN-side plugin backend, so it is on
//                    its own path and not behind onInbound.
//
// It used to have six. The other four — executeMainDomainCall,
// handleDataGet.checkGrant, handleDataSubscribe.checkGrant, and the
// event-subscribe case — were proven unreachable by construction: each
// re-tested the same predicate on the same plugin id, in the same
// synchronous turn, downstream of onInbound's guard. They have been deleted.
//
// CONSEQUENCE FOR TEST NAMING: there is no "guard site N" to
// name a test after any more. The describe blocks below are named for the
// VERB whose drop they prove, because the entry guard is the only thing that
// can refuse them. A test asserting that an inner guard refuses cannot fail
// and must not be written.
//
// The entry guard is not uniform, and that is deliberate — being the only
// check, it inherited the terminal-frame duty of the guards deleted behind
// it. Three exceptions, all covered below:
//   - `data-get` gets a `data-next {exposed:false}` reply, not silence.
//   - `call` gets a `call-error` reply, not silence: without a frame the
//     renderer's promise waits out rendererBridge's 30 s COMMAND_CALL_TIMEOUT_MS.
//   - reverse-direction data replies (rdata-sub-next / rdata-sub-end /
//     rdata-get-reply) are ADMITTED while deactivating, because each settles
//     an outbound call the plugin itself made, and those are promised to work
//     for the whole of deactivate().

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MainDataMirror } from "../mainDataMirror";
import type { PluginChannelEnvelope } from "@shared/pluginChannel";
import type { AccessGate } from "@shared/plugins/accessGate";
import type { PluginPhase } from "@shared/plugins/pluginLifecycle";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

// Mock runMainDomainCommand so main-domain calls don't need real domains.
const mockFindMainDomainCommand = vi.fn();
const mockRunMainDomainCommand = vi.fn();
vi.mock("../runMainDomainCommand", () => ({
  findMainDomainCommand: (...args: unknown[]) =>
    mockFindMainDomainCommand(...args),
  runMainDomainCommand: (...args: unknown[]) =>
    mockRunMainDomainCommand(...args),
}));

const { attachPluginChannel } = await import("../pluginChannel");
const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");
const { createPluginDataRegistry } = await import("../pluginDataRegistry");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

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

const ACTIVE_PLUGIN = "@test/active-plugin";
const UNKNOWN_PLUGIN = "@test/unknown-plugin";

function setup() {
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();
  const activeGate = makeGate(
    { pluginId: ACTIVE_PLUGIN, grants: parseAccess(["call:host.someCommand"]) },
    { onDenial: () => {} }
  );
  const getGate = vi.fn((pluginId: string) => {
    if (pluginId === ACTIVE_PLUGIN) return activeGate;
    return null;
  });

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase: (pluginId) => (pluginId === ACTIVE_PLUGIN ? "active" : undefined),
  });

  // Register a domain for the active plugin so executeCall can find commands.
  const handle = channel.createChannelForPlugin(ACTIVE_PLUGIN);
  handle.registerDomain({
    commands: {
      [`plugin:${ACTIVE_PLUGIN}/ping`]: () => "pong",
    },
  });

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  return { ipcMain, broadcast, getGate, channel, handle, fireInbound };
}

beforeEach(() => {
  electronLog.warn.mockClear();
  electronLog.error.mockClear();
  mockFindMainDomainCommand.mockReset();
  mockRunMainDomainCommand.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("pluginChannel identity validation", () => {
  describe("unknown/inactive pluginId — messages dropped", () => {
    // The drop is logged at debug, not warn: late inbound traffic during a
    // plugin's teardown is expected, and one warn per message flooded the log
    // at every deactivation and at quit.
    it("drops call messages from unknown plugin and logs it at debug", () => {
      const { fireInbound, broadcast } = setup();

      fireInbound({
        pluginId: UNKNOWN_PLUGIN,
        message: {
          kind: "call",
          callId: "c1",
          key: `plugin:${UNKNOWN_PLUGIN}/ping`,
          args: {},
        },
      });

      expect(broadcast).not.toHaveBeenCalled();
      expect(electronLog.debug).toHaveBeenCalledWith(
        expect.stringContaining(UNKNOWN_PLUGIN)
        // No second arg — the line is a single string.
      );
      expect(electronLog.debug).toHaveBeenCalledWith(
        expect.stringContaining("not accepting inbound messages")
      );
      expect(electronLog.warn).not.toHaveBeenCalled();
    });

    it("drops call-cancel messages from unknown plugin", () => {
      const { fireInbound, broadcast } = setup();

      fireInbound({
        pluginId: UNKNOWN_PLUGIN,
        message: { kind: "call-cancel", callId: "c2" },
      });

      expect(broadcast).not.toHaveBeenCalled();
      expect(electronLog.debug).toHaveBeenCalled();
    });

    it("drops event messages from unknown plugin", () => {
      const { fireInbound, broadcast } = setup();

      fireInbound({
        pluginId: UNKNOWN_PLUGIN,
        message: {
          kind: "event",
          key: `plugin:${UNKNOWN_PLUGIN}/something`,
          payload: { x: 1 },
        },
      });

      expect(broadcast).not.toHaveBeenCalled();
      expect(electronLog.debug).toHaveBeenCalled();
    });

    it("does not invoke main-domain executor for unknown plugin", () => {
      const { fireInbound } = setup();

      fireInbound({
        pluginId: UNKNOWN_PLUGIN,
        message: {
          kind: "call",
          callId: "c3",
          key: "someMainCommand",
          args: {},
        },
      });

      expect(mockFindMainDomainCommand).not.toHaveBeenCalled();
    });
  });

  describe("active pluginId — messages processed", () => {
    it("processes call messages for own-backend commands", async () => {
      const { fireInbound, broadcast } = setup();

      fireInbound({
        pluginId: ACTIVE_PLUGIN,
        message: {
          kind: "call",
          callId: "c10",
          key: `plugin:${ACTIVE_PLUGIN}/ping`,
          args: undefined,
        },
      });

      // The command returns "pong" — wait for the async executor.
      await vi.waitFor(() => {
        expect(broadcast).toHaveBeenCalledWith(
          ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
          expect.objectContaining({
            pluginId: ACTIVE_PLUGIN,
            message: expect.objectContaining({
              kind: "call-next",
              callId: "c10",
              value: "pong",
            }),
          })
        );
      });

      expect(electronLog.warn).not.toHaveBeenCalledWith(
        expect.stringContaining("not an active plugin")
      );
    });

    it("processes main-domain call messages for active plugin", () => {
      const { fireInbound } = setup();

      const mockImpl = vi.fn();
      mockFindMainDomainCommand.mockReturnValue(mockImpl);
      mockRunMainDomainCommand.mockReturnValue({ cancel: vi.fn() });

      fireInbound({
        pluginId: ACTIVE_PLUGIN,
        message: {
          kind: "call",
          callId: "c11",
          key: "host.someCommand",
          args: { foo: 1 },
        },
      });

      expect(mockFindMainDomainCommand).toHaveBeenCalledWith(
        "host.someCommand"
      );
      expect(mockRunMainDomainCommand).toHaveBeenCalled();
    });

    it("processes event messages for active plugin", () => {
      const { fireInbound, broadcast } = setup();
      const eventKey = `plugin:${ACTIVE_PLUGIN}/myEvent`;

      fireInbound({
        pluginId: ACTIVE_PLUGIN,
        message: {
          kind: "event",
          key: eventKey,
          payload: { data: 42 },
        },
      });

      // Event should be reflected to renderers.
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: ACTIVE_PLUGIN,
          message: expect.objectContaining({
            kind: "event",
            key: eventKey,
          }),
        })
      );
    });

    it("processes call-cancel for active plugin with an active call", async () => {
      const { fireInbound } = setup();

      // Start a call that won't complete immediately.
      fireInbound({
        pluginId: ACTIVE_PLUGIN,
        message: {
          kind: "call",
          callId: "c12",
          key: `plugin:${ACTIVE_PLUGIN}/ping`,
          args: undefined,
        },
      });

      // Now cancel it — should not warn about inactive plugin.
      fireInbound({
        pluginId: ACTIVE_PLUGIN,
        message: { kind: "call-cancel", callId: "c12" },
      });

      expect(electronLog.warn).not.toHaveBeenCalledWith(
        expect.stringContaining("not an active plugin")
      );
    });
  });
});

// ---------------------------------------------------------------------------
// Lifecycle oracle guard coverage — per-verb admit/refuse tests
// ---------------------------------------------------------------------------
// Admit cases prove the named handler runs and produces its normal outcome.
// Refuse cases are all stopped by the entry guard at onInbound, which is the
// only phase check on this path — see the file header. A mutable phase map
// lets tests flip a plugin's phase mid-run.

const PLUGIN_A = "@test/plugin-a";
const PLUGIN_B = "@test/plugin-b";
// Installed with a backend but deliberately given no channel handle and no
// registered domains, so the channel sees it as DORMANT. Verbs that wake a
// dormant target (data-get) then take their async wake path instead of the
// synchronous fast path A and B get.
const PLUGIN_DORMANT = "@test/plugin-dormant";

interface OracleSetupOpts {
  access?: readonly string[];
  targetAccess?: readonly string[];
  withDataRegistry?: boolean;
  withDataMirror?: boolean;
}

function oracleSetup(opts: OracleSetupOpts = {}) {
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();
  const phases: Record<string, PluginPhase> = Object.create(null);
  phases[PLUGIN_A] = "active";
  phases[PLUGIN_B] = "active";

  const gateA = makeGate(
    {
      pluginId: PLUGIN_A,
      grants: parseAccess(opts.access ?? ["call:host.someCommand"]),
    },
    { onDenial: () => {} }
  );
  const gateB = makeGate(
    { pluginId: PLUGIN_B, grants: parseAccess(opts.targetAccess ?? []) },
    { onDenial: () => {} }
  );
  const gates: Record<string, AccessGate> = Object.create(null);
  gates[PLUGIN_A] = gateA;
  gates[PLUGIN_B] = gateB;

  const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);
  const wakePlugin = vi.fn(() => Promise.resolve(true));
  const getTargetInfo = vi.fn((pluginId: string) => {
    if (
      pluginId === PLUGIN_A ||
      pluginId === PLUGIN_B ||
      pluginId === PLUGIN_DORMANT
    ) {
      return { exists: true, errored: false, hasBackend: true };
    }
    return { exists: false, errored: false, hasBackend: false };
  });

  const dataRegistry = opts.withDataRegistry
    ? createPluginDataRegistry()
    : undefined;

  // A recording stand-in for MainDataMirror. Only the three reverse-reply
  // handlers are exercised here; the rest satisfy the interface. The real
  // mirror's ownership validation lives in mainDataMirror.test.ts — what
  // these tests prove is whether onInbound ROUTES the reply at all.
  const mirrorCalls = {
    subNext: vi.fn(),
    subEnd: vi.fn(),
    getReply: vi.fn(),
  };
  const dataMirror = opts.withDataMirror
    ? ({
        on: vi.fn(() => ({
          dispose: vi.fn(),
          onEnd: vi.fn(() => ({ dispose: vi.fn() })),
        })),
        get: vi.fn(() => Promise.resolve(undefined)),
        handleSubNext: mirrorCalls.subNext,
        handleSubEnd: mirrorCalls.subEnd,
        handleGetReply: mirrorCalls.getReply,
        redrive: vi.fn(),
        disposeForPlugin: vi.fn(),
        dispose: vi.fn(),
      } as unknown as MainDataMirror)
    : undefined;

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase: (id) => phases[id],
    wakePlugin,
    getTargetInfo,
    dataRegistry,
    dataMirror,
  });

  const handleA = channel.createChannelForPlugin(PLUGIN_A);
  const handleB = channel.createChannelForPlugin(PLUGIN_B);

  // Register a domain for each plugin so they appear "active" (not dormant).
  // Without this, handleDataGet takes the async wake path and the reply
  // arrives in a later microtask — synchronous assertions would fail.
  handleA.registerDomain({
    commands: { [`plugin:${PLUGIN_A}/noop`]: () => null },
  });
  handleB.registerDomain({
    commands: { [`plugin:${PLUGIN_B}/noop`]: () => null },
  });

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  return {
    ipcMain,
    broadcast,
    phases,
    gates,
    getGate,
    channel,
    handleA,
    handleB,
    fireInbound,
    dataRegistry,
    mirrorCalls,
    wakePlugin,
  };
}

// ---- Verb: main-domain call (handler: executeMainDomainCall) --------------

describe("Entry guard — main-domain call", () => {
  it("admits when phase is active", () => {
    const { fireInbound } = oracleSetup();
    const mockImpl = vi.fn();
    mockFindMainDomainCommand.mockReturnValue(mockImpl);
    mockRunMainDomainCommand.mockReturnValue({ cancel: vi.fn() });

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "call",
        callId: "md1",
        key: "host.someCommand",
        args: {},
      },
    });

    expect(mockRunMainDomainCommand).toHaveBeenCalled();
  });

  it("admits when phase is loaded (dormant plugin can call main-domain)", () => {
    const { fireInbound, phases } = oracleSetup();
    phases[PLUGIN_A] = "loaded";
    const mockImpl = vi.fn();
    mockFindMainDomainCommand.mockReturnValue(mockImpl);
    mockRunMainDomainCommand.mockReturnValue({ cancel: vi.fn() });

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "call",
        callId: "md1b",
        key: "host.someCommand",
        args: {},
      },
    });

    expect(mockRunMainDomainCommand).toHaveBeenCalled();
  });

  it("refuses when phase is deactivating — replies call-error rather than dropping silently", () => {
    const { fireInbound, broadcast, phases } = oracleSetup();
    phases[PLUGIN_A] = "deactivating";
    mockFindMainDomainCommand.mockReturnValue(vi.fn());

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "call",
        callId: "md2",
        key: "host.someCommand",
        args: {},
      },
    });

    // Both halves: the guard refuses (the command does not run) and the
    // refusal settles the caller (a call-error frame is sent).
    expect(mockRunMainDomainCommand).not.toHaveBeenCalled();
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({
          kind: "call-error",
          callId: "md2",
          error: expect.stringContaining("is not accepting inbound messages"),
        }),
      })
    );
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("is not accepting inbound messages")
    );
  });

  it("call-error arrives promptly — no timer, same synchronous turn as the drop", () => {
    const { fireInbound, broadcast, phases } = oracleSetup();
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "call",
        callId: "md2b",
        key: `plugin:${PLUGIN_A}/noop`,
        args: {},
      },
    });

    // Asserted synchronously, with no await and no timer advance: the
    // settling frame is sent in the same turn as the refusal. Uses the
    // own-backend key route — the guard is upstream of the key split, so
    // every `call` shape is settled.
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        message: expect.objectContaining({
          kind: "call-error",
          callId: "md2b",
        }),
      })
    );
  });

  it("refuses when phase is undefined — dropped at onInbound, no call-error frame", () => {
    const { fireInbound, broadcast } = oracleSetup();
    mockFindMainDomainCommand.mockReturnValue(vi.fn());

    fireInbound({
      pluginId: "@test/ghost",
      message: {
        kind: "call",
        callId: "md3",
        key: "host.someCommand",
        args: {},
      },
    });

    // Deliberately NOT symmetric with the deactivating case above, which
    // does get a call-error. An undefined phase means no such plugin is
    // installed: there is no bridge holding a pending call to settle, and a
    // frame here would answer an unidentified sender.
    expect(mockRunMainDomainCommand).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("is not accepting inbound messages")
    );
  });
});

// ---- Verb: data-get (handler: handleDataGet), foreign key -----------------

describe("Entry guard — data-get", () => {
  it("admits when phase is active — returns real value", () => {
    const {
      fireInbound,
      broadcast,
      phases: _phases,
      dataRegistry,
    } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });

    // Plugin B exposes a data key
    dataRegistry!.expose(PLUGIN_B, "counter", 42);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-get",
        callId: "dg1",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({
          kind: "data-next",
          callId: "dg1",
          value: 42,
          exposed: true,
        }),
      })
    );
  });

  it("admits when phase is loaded — dormant plugin can issue data-get", () => {
    const { fireInbound, broadcast, phases, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    phases[PLUGIN_A] = "loaded";
    dataRegistry!.expose(PLUGIN_B, "counter", 99);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-get",
        callId: "dg1b",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({
          kind: "data-next",
          callId: "dg1b",
          value: 99,
          exposed: true,
        }),
      })
    );
  });

  it("refuses when phase is deactivating — replies data-next exposed:false rather than dropping", () => {
    const { fireInbound, broadcast, phases, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    phases[PLUGIN_A] = "deactivating";
    dataRegistry!.expose(PLUGIN_B, "counter", 42);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-get",
        callId: "dg2",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    // This test previously asserted silence and carried a comment saying
    // the design question was open. It is now closed: the entry guard
    // replies, because it is the only guard left and therefore inherited
    // the terminal-frame duty of the inner guard deleted behind it.
    //
    // The value must be withheld (the sender is being torn down and never
    // passed a grant check) but the promise must settle, so this asserts
    // BOTH halves — a reply arrives AND it does not leak the value 42.
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({
          kind: "data-next",
          callId: "dg2",
          value: undefined,
          exposed: false,
        }),
      })
    );
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("is not accepting inbound messages")
    );
  });

  it("refuses when phase is undefined — message dropped with no reply frame", () => {
    const { fireInbound, broadcast, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    dataRegistry!.expose(PLUGIN_B, "counter", 42);

    fireInbound({
      pluginId: "@test/ghost",
      message: {
        kind: "data-get",
        callId: "dg3",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    // Deliberately NOT symmetric with the deactivating case above. An
    // undefined phase means no such plugin is installed, so there is no
    // renderer store holding a pending get to settle, and a reply would
    // answer an unidentified sender. This asymmetry is the point of
    // the test — if someone "harmonises" the two branches, this fails.
    expect(broadcast).not.toHaveBeenCalled();
  });
});

// ---- data-get wake rejection (handleDataGet's async wake path) ------------
// wakePlugin REJECTS when the wake would close an activation cycle
// (MainPluginRuntime refuses a circular wait rather than awaiting a promise
// that can never settle). handleDataGet's wake runs in a floating
// `void (async () => ...)()`, so a rejected wake must still settle the caller
// with a refusal frame and must not escape as an unhandled rejection.
//
// The frame is the primary assertion: if the rejection escapes, no frame is
// sent and vi.waitFor times out inside this test, whereas vitest attributes
// an unhandled rejection to the run rather than to a specific test.

describe("data-get wake rejection", () => {
  it("treats a rejected wake as a failed wake: replies data-next exposed:false", async () => {
    const { fireInbound, broadcast, dataRegistry, wakePlugin } = oracleSetup({
      access: [`data:plugin:${PLUGIN_DORMANT}/counter`],
      withDataRegistry: true,
    });

    // The key IS exposed. If a rejected wake fell through to the read
    // instead of refusing, the frame below would carry 42/exposed:true —
    // so this fixture is what makes "refusal, not read" observable.
    dataRegistry!.expose(PLUGIN_DORMANT, "counter", 42);
    wakePlugin.mockRejectedValueOnce(
      new Error(
        `activation cycle refused: ${PLUGIN_A} is already waiting on ${PLUGIN_DORMANT}`
      )
    );

    // PLUGIN_DORMANT has no registered domains, so handleDataGet takes the
    // async wake path — the only data path with an await that can reject.
    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-get",
        callId: "dgw1",
        key: `plugin:${PLUGIN_DORMANT}/counter`,
      },
    });

    expect(wakePlugin).toHaveBeenCalledWith(PLUGIN_DORMANT);

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: PLUGIN_A,
          message: expect.objectContaining({
            kind: "data-next",
            callId: "dgw1",
            value: undefined,
            exposed: false,
          }),
        })
      );
    });

    // Exactly one frame: the refusal is terminal, not a prelude to a read.
    expect(broadcast).toHaveBeenCalledTimes(1);

    // The reason cannot ride the frame (denial is indistinguishable from
    // absence), so the log is the only trace of a refused wake.
    expect(electronLog.warn).toHaveBeenCalledWith(
      expect.stringContaining("activation cycle refused")
    );
  });

  it("a resolved wake on the same path still reads the value", async () => {
    // Positive control for the test above: without it, the refusal
    // assertion passes just as readily if the wake path were broken
    // outright (e.g. always refusing), rather than only on rejection.
    const { fireInbound, broadcast, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_DORMANT}/counter`],
      withDataRegistry: true,
    });
    dataRegistry!.expose(PLUGIN_DORMANT, "counter", 42);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-get",
        callId: "dgw2",
        key: `plugin:${PLUGIN_DORMANT}/counter`,
      },
    });

    await vi.waitFor(() => {
      expect(broadcast).toHaveBeenCalledWith(
        ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
        expect.objectContaining({
          pluginId: PLUGIN_A,
          message: expect.objectContaining({
            kind: "data-next",
            callId: "dgw2",
            value: 42,
            exposed: true,
          }),
        })
      );
    });
  });
});

// ---- Verb: data-subscribe (handler: handleDataSubscribe), foreign key -----

describe("Entry guard — data-subscribe", () => {
  it("admits when phase is active — subscription registers", () => {
    const { fireInbound, broadcast, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    const handle = dataRegistry!.expose(PLUGIN_B, "counter", 10);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-subscribe",
        subId: "ds1",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    // Trigger a value change — subscriber should receive it
    handle.set(20);

    // The registry uses microtask batching; wait for it
    return new Promise<void>((resolve) => {
      queueMicrotask(() => {
        expect(broadcast).toHaveBeenCalledWith(
          ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
          expect.objectContaining({
            pluginId: PLUGIN_A,
            message: expect.objectContaining({
              kind: "data-sub-next",
              subId: "ds1",
              value: 20,
            }),
          })
        );
        resolve();
      });
    });
  });

  it("refuses when phase is deactivating — subscription silently dropped", () => {
    const { fireInbound, broadcast, phases, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    phases[PLUGIN_A] = "deactivating";
    const handle = dataRegistry!.expose(PLUGIN_B, "counter", 10);

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-subscribe",
        subId: "ds2",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    handle.set(20);

    return new Promise<void>((resolve) => {
      queueMicrotask(() => {
        // No data-sub-next should be delivered — onInbound dropped it
        const subNextCalls = broadcast.mock.calls.filter(
          (c) =>
            c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
            (c[1] as PluginChannelEnvelope).message.kind === "data-sub-next"
        );
        expect(subNextCalls).toHaveLength(0);
        resolve();
      });
    });
  });

  it("refuses when phase is undefined — subscription silently dropped", () => {
    const { fireInbound, broadcast, dataRegistry } = oracleSetup({
      access: [`data:plugin:${PLUGIN_B}/counter`],
      withDataRegistry: true,
    });
    const handle = dataRegistry!.expose(PLUGIN_B, "counter", 10);

    fireInbound({
      pluginId: "@test/ghost",
      message: {
        kind: "data-subscribe",
        subId: "ds3",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    handle.set(20);

    return new Promise<void>((resolve) => {
      queueMicrotask(() => {
        const subNextCalls = broadcast.mock.calls.filter(
          (c) =>
            c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
            (c[1] as PluginChannelEnvelope).message.kind === "data-sub-next"
        );
        expect(subNextCalls).toHaveLength(0);
        resolve();
      });
    });
  });
});

// ---- Verb: event (the plain top-level drop) -------------------------------

describe("Entry guard — event (top-level drop)", () => {
  it("admits when phase is active — event reaches fan-out", () => {
    const { fireInbound, broadcast, phases } = oracleSetup();
    phases[PLUGIN_A] = "active";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "event",
        key: `plugin:${PLUGIN_A}/myEvent`,
        payload: { x: 1 },
      },
    });

    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({ kind: "event" }),
      })
    );
  });

  it("admits when phase is loaded — dormant plugin's messages pass", () => {
    const { fireInbound, broadcast, phases } = oracleSetup();
    phases[PLUGIN_A] = "loaded";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "event",
        key: `plugin:${PLUGIN_A}/myEvent`,
        payload: { x: 1 },
      },
    });

    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: PLUGIN_A,
        message: expect.objectContaining({ kind: "event" }),
      })
    );
  });

  it("refuses when phase is deactivating — message dropped, logged at debug", () => {
    const { fireInbound, broadcast, phases } = oracleSetup();
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "event",
        key: `plugin:${PLUGIN_A}/myEvent`,
        payload: { x: 1 },
      },
    });

    expect(broadcast).not.toHaveBeenCalled();
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("not accepting inbound messages")
    );
  });

  it("refuses when phase is undefined — message dropped, logged at debug", () => {
    const { fireInbound, broadcast } = oracleSetup();

    fireInbound({
      pluginId: "@test/ghost",
      message: {
        kind: "event",
        key: "plugin:@test/ghost/myEvent",
        payload: { x: 1 },
      },
    });

    expect(broadcast).not.toHaveBeenCalled();
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("not accepting inbound messages")
    );
  });
});

// ---- Verb: event-subscribe ------------------------------------------------

describe("Entry guard — event-subscribe", () => {
  it("admits when phase is active — foreign event subscription registers", () => {
    const {
      fireInbound,
      broadcast,
      phases: _phases2,
      handleA: _handleA,
    } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });

    // Subscribe PLUGIN_A's renderer to PLUGIN_B's event
    fireInbound({
      pluginId: PLUGIN_A,
      message: { kind: "event-subscribe", key: `plugin:${PLUGIN_B}/tick` },
    });

    // PLUGIN_B emits — PLUGIN_A's renderer should receive it
    fireInbound({
      pluginId: PLUGIN_B,
      message: {
        kind: "event",
        key: `plugin:${PLUGIN_B}/tick`,
        payload: { seq: 1 },
      },
    });

    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === PLUGIN_A &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames.length).toBeGreaterThanOrEqual(1);
  });

  it("refuses when phase is deactivating — event-subscribe dropped, logged at debug", () => {
    const { fireInbound, broadcast, phases } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: { kind: "event-subscribe", key: `plugin:${PLUGIN_B}/tick` },
    });

    // The top-level onInbound guard drops the message before the
    // event-subscribe case is reached.
    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("not accepting inbound messages")
    );

    // Verify no subscription was registered: emit from B, A should NOT receive
    broadcast.mockClear();
    phases[PLUGIN_A] = "active"; // restore so B's emit passes onInbound
    fireInbound({
      pluginId: PLUGIN_B,
      message: {
        kind: "event",
        key: `plugin:${PLUGIN_B}/tick`,
        payload: { seq: 2 },
      },
    });

    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === PLUGIN_A &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames).toHaveLength(0);
  });

  it("refuses when phase is undefined — event-subscribe dropped", () => {
    const { fireInbound, broadcast: _broadcast2 } = oracleSetup();

    fireInbound({
      pluginId: "@test/ghost",
      message: { kind: "event-subscribe", key: `plugin:${PLUGIN_B}/tick` },
    });

    expect(electronLog.debug).toHaveBeenCalledWith(
      expect.stringContaining("not accepting inbound messages")
    );
  });
});

// ---- Reverse-direction data replies: EXEMPT from the entry guard ----------
//
// These prove the fix for a live defect. The shape: a MAIN-side plugin awaits
// ctx.data.get() of a renderer-owned key from inside its own deactivate().
// buildDataNamespace routes that to MainDataMirror.get, which sends rdata-get
// to the renderer and arms a 10 s timer. The renderer answers with
// rdata-get-reply — under the CALLER's own plugin id. The caller's phase is
// "deactivating" for the whole of deactivate() (MainPluginRuntime sets it
// before the teardown IIFE and reverts only in the finally), so the entry
// guard used to drop the plugin's answer to its own question.
//
// Consequence: the get resolved undefined after 10 s, while
// DEACTIVATE_TIMEOUT_MS is 3 s — so the teardown was force-timed-out every
// time, and outbound calls from inside deactivate() were broken for this one
// namespace.
//
// Each test asserts the reply is routed for a DEACTIVATING caller AND (via
// the ownership note) that routing is not the same as trusting.

describe("Entry guard — reverse data replies are admitted while deactivating", () => {
  it("routes rdata-get-reply to the mirror when the caller is deactivating", () => {
    const { fireInbound, phases, mirrorCalls } = oracleSetup({
      withDataMirror: true,
    });
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "rdata-get-reply",
        callId: "rget-a-1",
        value: { count: 7 },
        exposed: true,
      },
    });

    expect(mirrorCalls.getReply).toHaveBeenCalledWith(
      PLUGIN_A,
      "rget-a-1",
      { count: 7 },
      true
    );
  });

  it("routes rdata-sub-next to the mirror when the caller is deactivating", () => {
    const { fireInbound, phases, mirrorCalls } = oracleSetup({
      withDataMirror: true,
    });
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: { kind: "rdata-sub-next", subId: "rsub-a-1", value: 5 },
    });

    expect(mirrorCalls.subNext).toHaveBeenCalledWith(PLUGIN_A, "rsub-a-1", 5);
  });

  it("routes rdata-sub-end to the mirror when the caller is deactivating", () => {
    const { fireInbound, phases, mirrorCalls } = oracleSetup({
      withDataMirror: true,
    });
    phases[PLUGIN_A] = "deactivating";

    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "rdata-sub-end",
        subId: "rsub-a-2",
        reason: "owner-deactivated",
      },
    });

    expect(mirrorCalls.subEnd).toHaveBeenCalledWith(
      PLUGIN_A,
      "rsub-a-2",
      "owner-deactivated"
    );
  });

  it("still drops a forward-direction data-subscribe from the same deactivating caller", async () => {
    // The exemption must be scoped to REPLIES. If it were widened to "any
    // rdata-ish verb" or applied to the whole message class, a deactivating
    // plugin could open NEW work during teardown. Sending both a reply and a
    // forward request from ONE caller in ONE phase is what lets this test see
    // an over-broad exemption — the reply must land and the request must
    // not, in the same run.
    const { fireInbound, phases, mirrorCalls, broadcast, dataRegistry } =
      oracleSetup({
        access: [`data:plugin:${PLUGIN_B}/counter`],
        withDataRegistry: true,
        withDataMirror: true,
      });
    phases[PLUGIN_A] = "deactivating";
    const handle = dataRegistry!.expose(PLUGIN_B, "counter", 10);

    // Reply — must be admitted.
    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "rdata-get-reply",
        callId: "rget-a-2",
        value: 1,
        exposed: true,
      },
    });

    // Forward request — must still be refused.
    fireInbound({
      pluginId: PLUGIN_A,
      message: {
        kind: "data-subscribe",
        subId: "ds-deact",
        key: `plugin:${PLUGIN_B}/counter`,
      },
    });

    expect(mirrorCalls.getReply).toHaveBeenCalledTimes(1);

    handle.set(20);
    await new Promise((r) => queueMicrotask(() => r(undefined)));

    const subNextFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).message.kind === "data-sub-next"
    );
    expect(subNextFrames).toHaveLength(0);
  });
});

// ---- Guard site 6: eventsExt.on (backend-side foreign event subscription) -

describe("Guard site — eventsExt.on (backend foreign subscription)", () => {
  it("admits when phase is active — backend handler receives events", () => {
    const {
      handleA,
      handleB,
      phases: _phases3,
    } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });

    const handler = vi.fn();
    handleA.events.on(`plugin:${PLUGIN_B}/tick`, handler);

    handleB.events.emit(`plugin:${PLUGIN_B}/tick`, { seq: 1 });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith([{ seq: 1 }]);
  });

  it("admits when phase is loaded — dormant plugin can subscribe to foreign events", () => {
    const { handleA, handleB, phases } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });
    phases[PLUGIN_A] = "loaded";

    const handler = vi.fn();
    handleA.events.on(`plugin:${PLUGIN_B}/tick`, handler);

    handleB.events.emit(`plugin:${PLUGIN_B}/tick`, { seq: 1 });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("refuses when phase is deactivating — throws", () => {
    const { handleA, phases } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });
    phases[PLUGIN_A] = "deactivating";

    expect(() => handleA.events.on(`plugin:${PLUGIN_B}/tick`, vi.fn())).toThrow(
      /not accepting inbound messages/
    );
  });

  it("refuses when phase is undefined — throws", () => {
    // Create a channel for a plugin that has no phase entry
    const { phases: _phases4 } = oracleSetup({
      access: [`events:plugin:${PLUGIN_B}/tick`],
    });
    // Simulate by creating a fresh setup where PLUGIN_A has no phase
    const ipcMain2 = makeIpcMain();
    const broadcast2 = vi.fn();
    const noPhases: Record<string, PluginPhase> = Object.create(null);
    // Only PLUGIN_B has a phase
    noPhases[PLUGIN_B] = "active";

    const gateA = makeGate(
      {
        pluginId: PLUGIN_A,
        grants: parseAccess([`events:plugin:${PLUGIN_B}/tick`]),
      },
      { onDenial: () => {} }
    );
    const gatesMap: Record<string, AccessGate> = Object.create(null);
    gatesMap[PLUGIN_A] = gateA;

    const channel2 = attachPluginChannel({
      ipcMain: ipcMain2,
      broadcast: broadcast2,
      getGate: (id) => gatesMap[id] ?? null,
      getPhase: (id) => noPhases[id],
      wakePlugin: vi.fn(() => Promise.resolve(true)),
      getTargetInfo: vi.fn(() => ({
        exists: true,
        errored: false,
        hasBackend: true,
      })),
    });

    const handleA2 = channel2.createChannelForPlugin(PLUGIN_A);

    expect(() =>
      handleA2.events.on(`plugin:${PLUGIN_B}/tick`, vi.fn())
    ).toThrow(/not accepting inbound messages/);
  });
});

// ---------------------------------------------------------------------------
// Data write from inside deactivate() observed by subscriber
// ---------------------------------------------------------------------------
// Teardown was reordered so notifySubscribersEnd (data-sub-end) runs AFTER
// deactivate(). A final data write from inside deactivate() must reach
// subscribers before data-sub-end.

describe("Data write during deactivate observed by subscriber before data-sub-end", () => {
  it("subscriber receives final value before data-sub-end", () => {
    const {
      fireInbound,
      broadcast,
      phases: _phases5,
      dataRegistry,
      channel,
    } = oracleSetup({
      targetAccess: [`data:plugin:${PLUGIN_A}/counter`],
      withDataRegistry: true,
    });

    // Plugin A exposes a data key
    const dataHandle = dataRegistry!.expose(PLUGIN_A, "counter", 0);

    // Plugin B subscribes to Plugin A's key via renderer-tier data-subscribe
    fireInbound({
      pluginId: PLUGIN_B,
      message: {
        kind: "data-subscribe",
        subId: "sub-f7",
        key: `plugin:${PLUGIN_A}/counter`,
      },
    });

    broadcast.mockClear();

    // Simulate what happens during deactivation:
    // 1. Plugin A writes a final value (inside deactivate())
    dataHandle.set(42);

    // 2. Flush the microtask queue so the registry delivers the value
    return new Promise<void>((resolve) => {
      queueMicrotask(() => {
        // 3. notifySubscribersEnd runs AFTER deactivate()
        channel.notifySubscribersEnd(PLUGIN_A);

        // Collect all data-sub-next and data-sub-end messages for sub-f7
        const relevantCalls = broadcast.mock.calls
          .filter((c) => c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER)
          .map((c) => (c[1] as PluginChannelEnvelope).message)
          .filter(
            (m) =>
              (m.kind === "data-sub-next" &&
                (m as { subId: string }).subId === "sub-f7") ||
              (m.kind === "data-sub-end" &&
                (m as { subId: string }).subId === "sub-f7")
          );

        // Must have received data-sub-next with value 42 BEFORE data-sub-end
        expect(relevantCalls.length).toBeGreaterThanOrEqual(2);

        const nextIdx = relevantCalls.findIndex(
          (m) =>
            m.kind === "data-sub-next" && (m as { value: unknown }).value === 42
        );
        const endIdx = relevantCalls.findIndex(
          (m) => m.kind === "data-sub-end"
        );

        expect(nextIdx).toBeGreaterThanOrEqual(0);
        expect(endIdx).toBeGreaterThanOrEqual(0);
        expect(nextIdx).toBeLessThan(endIdx);

        resolve();
      });
    });
  });
});
