// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for plugin data-plane deactivation behaviour:
// - In-flight data.get rejects when its target deactivates.
// - data.on subscribers receive a data-sub-end termination frame.
// - Foreign subscribers also receive the termination frame.
// - Exposed DataHandles are disposed on deactivation.
// - In-flight data.get whose issuer deactivates is silently dropped.
// - Termination signals are emitted BEFORE disposal.

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPluginDataRegistry } from "../pluginDataRegistry";

import type {
  PluginChannelEnvelope,
  PluginChannelMessage,
} from "@shared/pluginChannel";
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

const OWNER = "@test/data-owner";
const SUBSCRIBER = "@test/data-subscriber";

interface SetupOpts {
  subscriberAccess?: readonly string[];
  wakeDeferred?: { promise: Promise<boolean>; resolve: (v: boolean) => void };
  wakeResult?: boolean;
}

function setup(opts: SetupOpts = {}) {
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();
  const dataRegistry = createPluginDataRegistry();

  const ownerGate = makeGate(
    { pluginId: OWNER, grants: parseAccess([]) },
    { onDenial: () => {} }
  );
  const subscriberGate = makeGate(
    {
      pluginId: SUBSCRIBER,
      grants: parseAccess(opts.subscriberAccess ?? [`data:plugin:${OWNER}/*`]),
    },
    { onDenial: () => {} }
  );

  const gates: Record<string, AccessGate> = Object.create(null);
  gates[OWNER] = ownerGate;
  gates[SUBSCRIBER] = subscriberGate;

  const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);

  // Mutable phase map so deactivation tests can flip a plugin's phase.
  const phases: Record<string, PluginPhase> = Object.create(null);
  phases[OWNER] = "active";
  phases[SUBSCRIBER] = "active";
  const getPhase = vi.fn((pluginId: string) => phases[pluginId]);

  const getTargetInfo = vi.fn((pluginId: string) => {
    if (pluginId === OWNER) {
      return { exists: true, errored: false, hasBackend: true };
    }
    if (pluginId === SUBSCRIBER) {
      return { exists: true, errored: false, hasBackend: true };
    }
    return { exists: false, errored: false, hasBackend: false };
  });

  const wakePlugin = vi.fn((pluginId: string): Promise<boolean> => {
    if (opts.wakeDeferred && pluginId === OWNER) {
      return opts.wakeDeferred.promise;
    }
    if (pluginId === OWNER) {
      return Promise.resolve(opts.wakeResult ?? true);
    }
    return Promise.resolve(false);
  });

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase,
    wakePlugin,
    getTargetInfo,
    dataRegistry,
  });

  const ownerHandle = channel.createChannelForPlugin(OWNER);
  const subscriberHandle = channel.createChannelForPlugin(SUBSCRIBER);

  // Register a domain for the owner so it appears "active" (not dormant).
  ownerHandle.registerDomain({
    commands: { [`plugin:${OWNER}/noop`]: () => null },
    $source: "plugin",
  });

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  // Helper: extract broadcast calls for a specific plugin and message kind.
  function broadcastsFor(
    pluginId: string,
    kind: PluginChannelMessage["kind"]
  ): PluginChannelMessage[] {
    return broadcast.mock.calls
      .filter(
        (c) =>
          c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
          (c[1] as PluginChannelEnvelope).pluginId === pluginId &&
          (c[1] as PluginChannelEnvelope).message.kind === kind
      )
      .map((c) => (c[1] as PluginChannelEnvelope).message);
  }

  return {
    ipcMain,
    broadcast,
    dataRegistry,
    getGate,
    getPhase,
    wakePlugin,
    getTargetInfo,
    channel,
    ownerHandle,
    subscriberHandle,
    fireInbound,
    broadcastsFor,
    gates,
    phases,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// In-flight data.get rejects when target deactivates
// ---------------------------------------------------------------------------

describe("in-flight data.get — target deactivation", () => {
  it("rejects with a distinguishable error when the target deactivates mid-wake", async () => {
    let resolveWake!: (v: boolean) => void;
    const wakePromise = new Promise<boolean>((r) => {
      resolveWake = r;
    });

    const { broadcast, channel } = setup({
      wakeDeferred: { promise: wakePromise, resolve: resolveWake },
    });

    // Issue a data-get while the owner is dormant (no domains registered
    // yet — we need to remove the domain we registered in setup).
    channel.notifyInflight(OWNER);
    channel.notifySubscribersEnd(OWNER);
    channel.disposePlugin(OWNER);
    broadcast.mockClear();

    // Re-create the owner's channel so it's recognized as active.
    setup();
    // We need a fresh setup for this test — let's use a dedicated one.
    // Actually, let's just use the deferred wake approach directly.

    // Start fresh with a dormant target.
    let resolveWake2!: (v: boolean) => void;
    const wakePromise2 = new Promise<boolean>((r) => {
      resolveWake2 = r;
    });

    const s = setup({
      wakeDeferred: { promise: wakePromise2, resolve: resolveWake2 },
    });

    // Remove the owner's domain so it appears dormant (triggers wake path).
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.broadcast.mockClear();

    // Re-add the owner gate so messages aren't dropped.
    const ownerGate2 = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );
    s.gates[OWNER] = ownerGate2;

    // Fire a data-get from the subscriber
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-1",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // The data-get is now in-flight awaiting wakePlugin.
    // Deactivate the owner while the wake is pending.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    // The in-flight data-get should have been rejected.
    await vi.waitFor(() => {
      const errors = s.broadcastsFor(SUBSCRIBER, "call-error");
      expect(errors.length).toBeGreaterThanOrEqual(1);
      expect(
        errors.some(
          (m) =>
            m.kind === "call-error" &&
            (m as { callId: string }).callId === "dg-1" &&
            (m as { error: string }).error.includes("deactivated")
        )
      ).toBe(true);
    });

    // Resolve the wake so the promise settles (cleanup).
    resolveWake2(false);
  });

  it("delivers the data-next with exposed=false alongside the call-error", async () => {
    let resolveWake!: (v: boolean) => void;
    const wakePromise = new Promise<boolean>((r) => {
      resolveWake = r;
    });

    const s = setup({
      wakeDeferred: { promise: wakePromise, resolve: resolveWake },
    });

    // Remove owner's domain to make it dormant.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.broadcast.mockClear();
    const ownerGate = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );
    s.gates[OWNER] = ownerGate;

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-2",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // Deactivate the owner while wake is pending.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    await vi.waitFor(() => {
      const dataNexts = s.broadcastsFor(SUBSCRIBER, "data-next");
      expect(
        dataNexts.some(
          (m) =>
            m.kind === "data-next" &&
            (m as { callId: string }).callId === "dg-2" &&
            (m as { exposed: boolean }).exposed === false
        )
      ).toBe(true);
    });

    resolveWake(false);
  });
});

// ---------------------------------------------------------------------------
// In-flight data.get whose issuer deactivates — silently dropped
// ---------------------------------------------------------------------------

describe("in-flight data.get — issuer deactivation", () => {
  it("does not attempt delivery when the issuer deactivates mid-flight", async () => {
    let resolveWake!: (v: boolean) => void;
    const wakePromise = new Promise<boolean>((r) => {
      resolveWake = r;
    });

    const s = setup({
      wakeDeferred: { promise: wakePromise, resolve: resolveWake },
    });

    // Remove owner's domain to make it dormant.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.broadcast.mockClear();
    const ownerGate = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );
    s.gates[OWNER] = ownerGate;

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-issuer-1",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // Deactivate the SUBSCRIBER (issuer) while wake is pending.
    s.channel.notifyInflight(SUBSCRIBER);
    s.channel.notifySubscribersEnd(SUBSCRIBER);
    s.channel.disposePlugin(SUBSCRIBER);
    s.broadcast.mockClear();

    // Now resolve the wake — the data-get should NOT deliver.
    const ownerHandle2 = s.channel.createChannelForPlugin(OWNER);
    ownerHandle2.registerDomain({
      commands: { [`plugin:${OWNER}/noop`]: () => null },
      $source: "plugin",
    });
    s.dataRegistry.expose(OWNER, "counter", 42);
    resolveWake(true);

    await new Promise((r) => setTimeout(r, 50));

    // No data-next or call-error should have been sent to the subscriber.
    const subscriberFrames = s.broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === SUBSCRIBER
    );
    expect(subscriberFrames).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// data.on subscribers receive termination signal
// ---------------------------------------------------------------------------

describe("data.on subscribers — termination signal on deactivation", () => {
  it("subscriber receives data-sub-end with a reason when the owner deactivates", async () => {
    const s = setup();

    // Owner exposes a key.
    s.dataRegistry.expose(OWNER, "status", "active");

    // Subscriber subscribes via renderer channel.
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-subscribe",
        subId: "sub-1",
        key: `plugin:${OWNER}/status`,
      },
    });

    // Wait for the replay-1 delivery.
    await vi.waitFor(() => {
      const subs = s.broadcastsFor(SUBSCRIBER, "data-sub-next");
      expect(subs.length).toBeGreaterThanOrEqual(1);
    });

    s.broadcast.mockClear();

    // Deactivate the owner.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    // Subscriber should receive data-sub-end.
    await vi.waitFor(() => {
      const ends = s.broadcastsFor(SUBSCRIBER, "data-sub-end");
      expect(ends.length).toBe(1);
      const end = ends[0] as { kind: string; subId: string; reason: string };
      expect(end.subId).toBe("sub-1");
      expect(end.reason).toContain("deactivated");
    });
  });

  it("subscriber can distinguish termination from an undefined value", async () => {
    const s = setup();

    s.dataRegistry.expose(OWNER, "val", "hello");

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-subscribe",
        subId: "sub-distinguish",
        key: `plugin:${OWNER}/val`,
      },
    });

    await vi.waitFor(() => {
      const subs = s.broadcastsFor(SUBSCRIBER, "data-sub-next");
      expect(subs.length).toBeGreaterThanOrEqual(1);
    });

    s.broadcast.mockClear();

    // Deactivate the owner.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    // The subscriber receives data-sub-end (kind !== "data-sub-next"),
    // not a data-sub-next with value=undefined.
    const allFrames = s.broadcast.mock.calls
      .filter(
        (c) =>
          c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
          (c[1] as PluginChannelEnvelope).pluginId === SUBSCRIBER
      )
      .map((c) => (c[1] as PluginChannelEnvelope).message);

    const subNexts = allFrames.filter((m) => m.kind === "data-sub-next");
    const subEnds = allFrames.filter((m) => m.kind === "data-sub-end");

    // No data-sub-next with undefined — only data-sub-end.
    expect(subNexts).toHaveLength(0);
    expect(subEnds).toHaveLength(1);
    expect((subEnds[0] as { reason: string }).reason).toBeTruthy();
  });

  it("foreign subscriber also receives the termination frame", async () => {
    // The subscriber is a different plugin from the owner — this is the
    // "foreign" case. Our setup already models this (SUBSCRIBER !== OWNER).
    const s = setup();

    s.dataRegistry.expose(OWNER, "shared-val", 100);

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-subscribe",
        subId: "sub-foreign",
        key: `plugin:${OWNER}/shared-val`,
      },
    });

    await vi.waitFor(() => {
      const subs = s.broadcastsFor(SUBSCRIBER, "data-sub-next");
      expect(subs.length).toBeGreaterThanOrEqual(1);
    });

    s.broadcast.mockClear();

    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    await vi.waitFor(() => {
      const ends = s.broadcastsFor(SUBSCRIBER, "data-sub-end");
      expect(ends.length).toBe(1);
      const end = ends[0] as { kind: string; subId: string; reason: string };
      expect(end.subId).toBe("sub-foreign");
      expect(end.reason).toContain("deactivated");
    });
  });
});

// ---------------------------------------------------------------------------
// Exposed handles are disposed on deactivation
// ---------------------------------------------------------------------------

describe("exposed DataHandles — disposal on deactivation", () => {
  it("a later get reports exposed=false after the owner deactivates", () => {
    const s = setup();

    s.dataRegistry.expose(OWNER, "myKey", "value");

    // Before deactivation: exposed=true.
    const before = s.dataRegistry.get(OWNER, "myKey");
    expect(before.exposed).toBe(true);
    expect(before.value).toBe("value");

    // Deactivate the owner (notifyInflight + notifySubscribersEnd + disposePlugin).
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    // After deactivation: exposed=false.
    const after = s.dataRegistry.get(OWNER, "myKey");
    expect(after.exposed).toBe(false);
  });

  it("multiple exposed keys are all disposed", () => {
    const s = setup();

    s.dataRegistry.expose(OWNER, "a", 1);
    s.dataRegistry.expose(OWNER, "b", 2);
    s.dataRegistry.expose(OWNER, "c", 3);

    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    expect(s.dataRegistry.get(OWNER, "a").exposed).toBe(false);
    expect(s.dataRegistry.get(OWNER, "b").exposed).toBe(false);
    expect(s.dataRegistry.get(OWNER, "c").exposed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// data-get passing-path coverage
// ---------------------------------------------------------------------------

describe("data-get — synchronous fast path", () => {
  it("returns the real value with exposed=true when the target has domains registered", () => {
    const s = setup();

    // Owner already has a domain registered (setup does this). Expose a key.
    s.dataRegistry.expose(OWNER, "counter", 42);

    // Fire a data-get from the subscriber.
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-sync-1",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // Synchronous fast path — the reply should already be in the broadcast.
    const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
    expect(replies).toHaveLength(1);
    const reply = replies[0] as {
      kind: string;
      callId: string;
      value: unknown;
      exposed: boolean;
    };
    expect(reply.callId).toBe("dg-sync-1");
    expect(reply.value).toBe(42);
    expect(reply.exposed).toBe(true);

    // No wake attempted — the target was already active.
    expect(s.wakePlugin).not.toHaveBeenCalled();
  });

  it("returns exposed=false when the target exists but the key is not exposed", () => {
    const s = setup();

    // Owner has domains but has NOT exposed "missing-key".
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-sync-miss",
        key: `plugin:${OWNER}/missing-key`,
      },
    });

    const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
    expect(replies).toHaveLength(1);
    const reply = replies[0] as {
      kind: string;
      callId: string;
      value: unknown;
      exposed: boolean;
    };
    expect(reply.callId).toBe("dg-sync-miss");
    expect(reply.exposed).toBe(false);
    expect(reply.value).toBeUndefined();
  });
});

describe("data-get — async wake path", () => {
  it("wakes a dormant target and delivers the value it exposed during activation", async () => {
    const s = setup({ wakeResult: true });

    // Remove the owner's domain so it appears dormant (triggers wake path).
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.broadcast.mockClear();

    // Re-add the owner gate so messages aren't dropped.
    const ownerGate = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );
    s.gates[OWNER] = ownerGate;

    // Fire a data-get from the subscriber.
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-wake-1",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // wakePlugin should have been called.
    expect(s.wakePlugin).toHaveBeenCalledWith(OWNER);

    // Simulate the owner exposing data during activation (before wake resolves).
    const ownerHandle2 = s.channel.createChannelForPlugin(OWNER);
    ownerHandle2.registerDomain({
      commands: { [`plugin:${OWNER}/noop`]: () => null },
      $source: "plugin",
    });
    s.dataRegistry.expose(OWNER, "counter", 99);

    // Wait for the wake to resolve and the reply to arrive.
    await vi.waitFor(() => {
      const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
      expect(replies.length).toBeGreaterThanOrEqual(1);
      const reply = replies.find(
        (m) => (m as { callId: string }).callId === "dg-wake-1"
      ) as { callId: string; value: unknown; exposed: boolean } | undefined;
      expect(reply).toBeDefined();
      expect(reply!.exposed).toBe(true);
      expect(reply!.value).toBe(99);
    });
  });

  it("returns exposed=false when wakePlugin returns false", async () => {
    const s = setup({ wakeResult: false });

    // Remove the owner's domain so it appears dormant.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.broadcast.mockClear();
    s.gates[OWNER] = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-wake-fail",
        key: `plugin:${OWNER}/counter`,
      },
    });

    await vi.waitFor(() => {
      const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
      const reply = replies.find(
        (m) => (m as { callId: string }).callId === "dg-wake-fail"
      ) as { callId: string; value: unknown; exposed: boolean } | undefined;
      expect(reply).toBeDefined();
      expect(reply!.exposed).toBe(false);
    });
  });
});

describe("data-get — target does not exist / errored / no backend", () => {
  it("returns exposed=false when the target does not exist", () => {
    const s = setup();

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-noexist",
        key: "plugin:@nonexistent/plugin/someKey",
      },
    });

    const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
    expect(replies).toHaveLength(1);
    const reply = replies[0] as {
      callId: string;
      exposed: boolean;
    };
    expect(reply.callId).toBe("dg-noexist");
    expect(reply.exposed).toBe(false);
  });
});

describe("data-get — gate denial on a foreign key", () => {
  it("replies exposed=false for an ungranted foreign key (not silence)", () => {
    // subscriberAccess is empty — no grant for the owner's keys.
    const s = setup({ subscriberAccess: [] });

    s.dataRegistry.expose(OWNER, "secret", "classified");

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-denied",
        key: `plugin:${OWNER}/secret`,
      },
    });

    // The reply must be a data-next with exposed=false, not silence.
    // A silent path would become a hung promise now that getAsync() exists.
    const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
    expect(replies).toHaveLength(1);
    const reply = replies[0] as {
      callId: string;
      value: unknown;
      exposed: boolean;
    };
    expect(reply.callId).toBe("dg-denied");
    expect(reply.exposed).toBe(false);
    expect(reply.value).toBeUndefined();
  });

  // On re-derivation: resolveDataKey can return kind "foreign"
  // with an EMPTY owner. `plugin:/x` parses successfully — there IS a slash, so
  // parsePluginKey returns { id: "", localKey: "x" } rather than null — and
  // validateEntry accepts a `data:plugin:/*` grant because it only checks that
  // the prefix parses, not that the id is non-empty. Before this guard replied,
  // handleDataGet hit a bare `return` and sent no frame at all, hanging the
  // caller's promise. That is distinguishable from absence, so it broke the
  // denial-equals-absence invariant on the one path where the new resolver
  // differed from the old parsePluginKey branch.
  it("replies exposed=false for a granted plugin key with an empty owner id (no hung promise)", () => {
    const s = setup({ subscriberAccess: ["data:plugin:/*"] });

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-get",
        callId: "dg-empty-owner",
        key: "plugin:/x",
      },
    });

    const replies = s.broadcastsFor(SUBSCRIBER, "data-next");
    expect(replies).toHaveLength(1);
    const reply = replies[0] as {
      callId: string;
      value: unknown;
      exposed: boolean;
    };
    expect(reply.callId).toBe("dg-empty-owner");
    expect(reply.exposed).toBe(false);
    expect(reply.value).toBeUndefined();
  });
});

describe("data-subscribe — does NOT wake dormant target (no-wake arm)", () => {
  it("does not call wakePlugin when subscribing to a dormant target's key", () => {
    const s = setup();

    // Remove the owner's domain so it appears dormant.
    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);
    s.wakePlugin.mockClear();
    s.broadcast.mockClear();
    s.gates[OWNER] = makeGate(
      { pluginId: OWNER, grants: parseAccess([]) },
      { onDenial: () => {} }
    );

    // Subscribe via data-subscribe (not data-get).
    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-subscribe",
        subId: "sub-dormant",
        key: `plugin:${OWNER}/counter`,
      },
    });

    // wakePlugin must NOT have been called.
    expect(s.wakePlugin).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Ordering: termination signals fire BEFORE disposal
// ---------------------------------------------------------------------------

describe("ordering — termination signals before disposal", () => {
  it("data-sub-end is emitted before the registry entry is disposed", async () => {
    const s = setup();

    s.dataRegistry.expose(OWNER, "ordered-key", "initial");

    s.fireInbound({
      pluginId: SUBSCRIBER,
      message: {
        kind: "data-subscribe",
        subId: "sub-order",
        key: `plugin:${OWNER}/ordered-key`,
      },
    });

    await vi.waitFor(() => {
      const subs = s.broadcastsFor(SUBSCRIBER, "data-sub-next");
      expect(subs.length).toBeGreaterThanOrEqual(1);
    });

    // Track the order of operations: we'll check that data-sub-end was
    // sent and that the registry reports exposed=false AFTER.
    let subEndSeen = false;
    let registryExposedAtSubEnd: boolean | null = null;

    // Intercept broadcast to capture the moment data-sub-end fires.
    const origBroadcast = s.broadcast.getMockImplementation() ?? s.broadcast;
    s.broadcast.mockImplementation((...args: unknown[]) => {
      const envelope = args[1] as PluginChannelEnvelope | undefined;
      if (envelope?.message?.kind === "data-sub-end") {
        subEndSeen = true;
        // At this moment, the registry should still report exposed=true
        // because disposal hasn't happened yet.
        registryExposedAtSubEnd = s.dataRegistry.get(
          OWNER,
          "ordered-key"
        ).exposed;
      }
      // Call through if there was an original implementation.
      if (
        typeof origBroadcast === "function" &&
        origBroadcast !== s.broadcast
      ) {
        return origBroadcast(...args);
      }
    });

    s.channel.notifyInflight(OWNER);
    s.channel.notifySubscribersEnd(OWNER);
    s.channel.disposePlugin(OWNER);

    expect(subEndSeen).toBe(true);
    // The registry entry was still alive when data-sub-end fired.
    expect(registryExposedAtSubEnd).toBe(true);
    // After disposePlugin completes, the registry reports not exposed.
    expect(s.dataRegistry.get(OWNER, "ordered-key").exposed).toBe(false);
  });
});
