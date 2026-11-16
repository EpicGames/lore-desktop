// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for cross-plugin event subscriptions (foreign event fan-out).
// Covers: granted/ungranted foreign subscriptions (backend + renderer tiers),
// _-key privacy, no-replay, no-wake-on-subscribe, bare-key auto-prefix,
// unsubscribe/deactivation cleanup.

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

const OWNER = "@test/owner";
const SUBSCRIBER = "@test/subscriber";
const THIRD = "@test/third";

interface SetupOpts {
  ownerId?: string;
  subscriberId?: string;
  thirdId?: string;
  subscriberAccess?: readonly string[];
  thirdAccess?: readonly string[];
}

function setup(opts: SetupOpts = {}) {
  const ownerId = opts.ownerId ?? OWNER;
  const subscriberId = opts.subscriberId ?? SUBSCRIBER;
  const thirdId = opts.thirdId ?? THIRD;
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();

  const ownerGate = makeGate(
    { pluginId: ownerId, grants: parseAccess([]) },
    { onDenial: () => {} }
  );
  const subscriberGate = makeGate(
    {
      pluginId: subscriberId,
      grants: parseAccess(opts.subscriberAccess ?? []),
    },
    { onDenial: () => {} }
  );
  const thirdGate = makeGate(
    { pluginId: thirdId, grants: parseAccess(opts.thirdAccess ?? []) },
    { onDenial: () => {} }
  );

  const gates: Record<string, AccessGate> = Object.create(null);
  gates[ownerId] = ownerGate;
  gates[subscriberId] = subscriberGate;
  gates[thirdId] = thirdGate;

  const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);
  const wakePlugin = vi.fn(() => Promise.resolve(false));
  const getTargetInfo = vi.fn(() => ({
    exists: false,
    errored: false,
    hasBackend: false,
  }));

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase: () => "active",
    wakePlugin,
    getTargetInfo,
  });

  const ownerHandle = channel.createChannelForPlugin(ownerId);
  const subscriberHandle = channel.createChannelForPlugin(subscriberId);
  const thirdHandle = channel.createChannelForPlugin(thirdId);

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  return {
    ownerId,
    subscriberId,
    thirdId,
    ipcMain,
    broadcast,
    getGate,
    wakePlugin,
    channel,
    ownerHandle,
    subscriberHandle,
    thirdHandle,
    fireInbound,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

// Mixed-tier block: only tests 1 and 8c are renderer-origin (they route
// through fireInbound → onInbound). The rest subscribe/emit via the main-tier
// handle API (subscriberHandle.events.on / ownerHandle.events.emit), which is
// the backend path and does not touch onInbound. Titled for both tiers so the
// block is not credited with renderer-tier coverage it only partly has.
describe("cross-plugin events — foreign subscriptions (renderer-tier and backend-tier)", () => {
  it("1. granted foreign renderer subscriber receives event on emit", () => {
    const { broadcast, fireInbound, ownerId, subscriberId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/x`],
    });

    // Subscriber's renderer subscribes to owner's event
    fireInbound({
      pluginId: subscriberId,
      message: { kind: "event-subscribe", key: `plugin:${ownerId}/x` },
    });

    // Owner emits via the channel (renderer-origin emit)
    fireInbound({
      pluginId: ownerId,
      message: {
        kind: "event",
        key: `plugin:${ownerId}/x`,
        payload: { data: 42 },
      },
    });

    // Owner's renderer should receive the event
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: ownerId,
        message: expect.objectContaining({
          kind: "event",
          key: `plugin:${ownerId}/x`,
          payload: { data: 42 },
        }),
      })
    );

    // Subscriber's renderer should also receive the event
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: subscriberId,
        message: expect.objectContaining({
          kind: "event",
          key: `plugin:${ownerId}/x`,
          payload: { data: 42 },
        }),
      })
    );
  });

  it("2. granted foreign backend subscriber (main-tier ext.on) receives event", () => {
    const { ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/y`],
    });

    const handler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/y`, handler);

    // Owner emits via main-tier ext.emit
    ownerHandle.events.emit(`plugin:${ownerId}/y`, { val: "hello" });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith([{ val: "hello" }]);
  });

  it("3. ungranted subscribe → denied at subscribe time; later emit delivers NOTHING", () => {
    const {
      broadcast,
      ownerHandle,
      subscriberHandle,
      fireInbound,
      ownerId,
      thirdId,
    } = setup({
      subscriberAccess: [],
      thirdAccess: [],
    });

    // Backend subscribe — should throw GrantDenied
    expect(() =>
      subscriberHandle.events.on(`plugin:${ownerId}/secret`, vi.fn())
    ).toThrow(/denied/i);

    // Renderer subscribe — should be dropped (no error frame sent)
    fireInbound({
      pluginId: thirdId,
      message: {
        kind: "event-subscribe",
        key: `plugin:${ownerId}/secret`,
      },
    });

    // Should NOT receive a call-error frame for the denied subscribe
    const callErrorFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).message.kind === "call-error"
    );
    expect(callErrorFrames).toHaveLength(0);

    broadcast.mockClear();

    // Owner emits — neither subscriber nor third should receive
    ownerHandle.events.emit(`plugin:${ownerId}/secret`, { leaked: true });

    // Only owner's renderer should get the event
    const eventFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(eventFrames).toHaveLength(1);
    expect((eventFrames[0][1] as PluginChannelEnvelope).pluginId).toBe(ownerId);
  });

  it("4. _-key foreign subscribe denied even with wildcard grant; owner still receives own _-event", () => {
    const { broadcast, ownerHandle, subscriberHandle, ownerId, subscriberId } =
      setup({
        subscriberAccess: [`events:plugin:${OWNER}/*`],
      });

    // Wildcard grant matches public keys but _-keys are private
    expect(() =>
      subscriberHandle.events.on(`plugin:${ownerId}/_internal`, vi.fn())
    ).toThrow(/denied/i);

    // Owner can still subscribe to and receive own _-events
    const ownerHandler = vi.fn();
    ownerHandle.events.on(`plugin:${ownerId}/_internal`, ownerHandler);
    ownerHandle.events.emit(`plugin:${ownerId}/_internal`, { private: true });

    expect(ownerHandler).toHaveBeenCalledTimes(1);
    expect(ownerHandler).toHaveBeenCalledWith([{ private: true }]);

    // Subscriber's renderer should NOT receive the _-event
    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === subscriberId &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames).toHaveLength(0);
  });

  it("5. no replay: subscribe after an emit → nothing delivered until next emit", () => {
    const { ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/late`],
    });

    // Owner emits BEFORE subscriber subscribes
    ownerHandle.events.emit(`plugin:${ownerId}/late`, { seq: 1 });

    // Now subscriber subscribes
    const handler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/late`, handler);

    // Handler should NOT have been called (no replay)
    expect(handler).not.toHaveBeenCalled();

    // Next emit should deliver
    ownerHandle.events.emit(`plugin:${ownerId}/late`, { seq: 2 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith([{ seq: 2 }]);
  });

  it("6. no wake-on-subscribe: subscribing to a dormant plugin's events never calls wakePlugin", () => {
    const { subscriberHandle, wakePlugin, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/wake-test`],
    });

    subscriberHandle.events.on(`plugin:${ownerId}/wake-test`, vi.fn());

    expect(wakePlugin).not.toHaveBeenCalled();
  });

  it("7. bare-key emit auto-prefix: emitting 'x' from owner produces plugin:owner/x; spoofing produces double-prefix", () => {
    const { broadcast, ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/x`],
    });

    const subscriberHandler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/x`, subscriberHandler);

    // Owner emits bare key "x" — auto-prefixed to plugin:owner/x
    ownerHandle.events.emit(`plugin:${ownerId}/x`, { bare: true });

    expect(subscriberHandler).toHaveBeenCalledTimes(1);
    expect(subscriberHandler).toHaveBeenCalledWith([{ bare: true }]);

    subscriberHandler.mockClear();

    // Spoofing attempt: emitting "plugin:other/x" as a bare key becomes
    // "plugin:owner/plugin:other/x" — should NOT reach plugin:other/x subscribers
    ownerHandle.events.emit(
      `plugin:${ownerId}/plugin:${SUBSCRIBER}/x`,
      "spoofed"
    );

    // The subscriber listening on plugin:owner/x should NOT receive this
    // (different key)
    expect(subscriberHandler).not.toHaveBeenCalled();

    // Verify the double-prefixed key was emitted (to owner's own renderers)
    expect(broadcast).toHaveBeenCalledWith(
      ipcEvent.PLUGIN_MESSAGE_TO_RENDERER,
      expect.objectContaining({
        pluginId: ownerId,
        message: expect.objectContaining({
          kind: "event",
          key: `plugin:${ownerId}/plugin:${SUBSCRIBER}/x`,
        }),
      })
    );
  });

  it("8. unsubscribe/deactivation cleanup: after subscriber deactivates, emits no longer reach it", () => {
    const {
      broadcast,
      ownerHandle,
      subscriberHandle,
      channel,
      ownerId,
      subscriberId,
    } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/cleanup`],
    });

    // Backend subscription
    const handler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/cleanup`, handler);

    // Verify it works
    ownerHandle.events.emit(`plugin:${ownerId}/cleanup`, { seq: 1 });
    expect(handler).toHaveBeenCalledTimes(1);

    // Deactivate subscriber
    channel.notifyInflight(subscriberId);
    channel.notifySubscribersEnd(subscriberId);
    channel.disposePlugin(subscriberId);

    handler.mockClear();
    broadcast.mockClear();

    // Emit again — subscriber should NOT receive
    ownerHandle.events.emit(`plugin:${ownerId}/cleanup`, { seq: 2 });
    expect(handler).not.toHaveBeenCalled();

    // Only owner's renderer should get the event
    const eventFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(eventFrames).toHaveLength(1);
    expect((eventFrames[0][1] as PluginChannelEnvelope).pluginId).toBe(ownerId);
  });

  it("8b. unsubscribe via dispose(): after handler.dispose(), emits no longer reach subscriber", () => {
    const { broadcast, ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/unsub`],
    });

    const handler = vi.fn();
    const sub = subscriberHandle.events.on(`plugin:${ownerId}/unsub`, handler);

    // Verify it works
    ownerHandle.events.emit(`plugin:${ownerId}/unsub`, { seq: 1 });
    expect(handler).toHaveBeenCalledTimes(1);

    // Unsubscribe via dispose
    sub.dispose();

    handler.mockClear();
    broadcast.mockClear();

    // Emit again — subscriber should NOT receive
    ownerHandle.events.emit(`plugin:${ownerId}/unsub`, { seq: 2 });
    expect(handler).not.toHaveBeenCalled();

    // Only owner's renderer should get the event
    const eventFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(eventFrames).toHaveLength(1);
    expect((eventFrames[0][1] as PluginChannelEnvelope).pluginId).toBe(ownerId);
  });

  it("8c. renderer-tier unsubscribe: event-unsubscribe removes renderer fan-out", () => {
    const { broadcast, ownerHandle, fireInbound, ownerId, subscriberId } =
      setup({
        subscriberAccess: [`events:plugin:${OWNER}/rendUnsub`],
      });

    // Subscribe renderer
    fireInbound({
      pluginId: subscriberId,
      message: {
        kind: "event-subscribe",
        key: `plugin:${ownerId}/rendUnsub`,
      },
    });

    // Unsubscribe renderer
    fireInbound({
      pluginId: subscriberId,
      message: {
        kind: "event-unsubscribe",
        key: `plugin:${ownerId}/rendUnsub`,
      },
    });

    broadcast.mockClear();

    // Emit — subscriber renderer should NOT receive
    ownerHandle.events.emit(`plugin:${ownerId}/rendUnsub`, { gone: true });

    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === subscriberId &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames).toHaveLength(0);
  });
});

describe("cross-plugin events — wildcard grants", () => {
  it("wildcard events:plugin:owner/* grants access to all public keys", () => {
    const { ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/*`],
    });

    const handlerA = vi.fn();
    const handlerB = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/a`, handlerA);
    subscriberHandle.events.on(`plugin:${ownerId}/b`, handlerB);

    ownerHandle.events.emit(`plugin:${ownerId}/a`, "alpha");
    ownerHandle.events.emit(`plugin:${ownerId}/b`, "beta");

    expect(handlerA).toHaveBeenCalledWith(["alpha"]);
    expect(handlerB).toHaveBeenCalledWith(["beta"]);
  });
});

describe("cross-plugin events — owner always receives own events", () => {
  it("owner backend handler receives own event regardless of foreign subscribers", () => {
    const { ownerHandle, subscriberHandle, ownerId } = setup({
      subscriberAccess: [`events:plugin:${OWNER}/shared`],
    });

    const ownerHandler = vi.fn();
    const subHandler = vi.fn();
    ownerHandle.events.on(`plugin:${ownerId}/shared`, ownerHandler);
    subscriberHandle.events.on(`plugin:${ownerId}/shared`, subHandler);

    ownerHandle.events.emit(`plugin:${ownerId}/shared`, "both");

    expect(ownerHandler).toHaveBeenCalledWith(["both"]);
    expect(subHandler).toHaveBeenCalledWith(["both"]);
  });
});

// ---------------------------------------------------------------------------
// Lifecycle oracle guard coverage for event subscription sites
// ---------------------------------------------------------------------------
// Mutable-phase setup so tests can flip a plugin's phase mid-run.

function mutablePhaseSetup(
  opts: SetupOpts & { phases?: Record<string, PluginPhase> } = {}
) {
  const ownerId = opts.ownerId ?? OWNER;
  const subscriberId = opts.subscriberId ?? SUBSCRIBER;
  const thirdId = opts.thirdId ?? THIRD;
  const ipcMain = makeIpcMain();
  const broadcast = vi.fn();

  const phases: Record<string, PluginPhase> = Object.create(null);
  phases[ownerId] = opts.phases?.[ownerId] ?? "active";
  phases[subscriberId] = opts.phases?.[subscriberId] ?? "active";
  phases[thirdId] = opts.phases?.[thirdId] ?? "active";
  if (opts.phases) {
    for (const [k, v] of Object.entries(opts.phases)) {
      phases[k] = v;
    }
  }

  const ownerGate = makeGate(
    { pluginId: ownerId, grants: parseAccess([]) },
    { onDenial: () => {} }
  );
  const subscriberGate = makeGate(
    {
      pluginId: subscriberId,
      grants: parseAccess(opts.subscriberAccess ?? []),
    },
    { onDenial: () => {} }
  );
  const thirdGate = makeGate(
    { pluginId: thirdId, grants: parseAccess(opts.thirdAccess ?? []) },
    { onDenial: () => {} }
  );

  const gates: Record<string, AccessGate> = Object.create(null);
  gates[ownerId] = ownerGate;
  gates[subscriberId] = subscriberGate;
  gates[thirdId] = thirdGate;

  const getGate = vi.fn((pluginId: string) => gates[pluginId] ?? null);
  const wakePlugin = vi.fn(() => Promise.resolve(false));
  const getTargetInfo = vi.fn(() => ({
    exists: false,
    errored: false,
    hasBackend: false,
  }));

  const channel = attachPluginChannel({
    ipcMain,
    broadcast,
    getGate,
    getPhase: (id) => phases[id],
    wakePlugin,
    getTargetInfo,
  });

  const ownerHandle = channel.createChannelForPlugin(ownerId);
  const subscriberHandle = channel.createChannelForPlugin(subscriberId);
  const thirdHandle = channel.createChannelForPlugin(thirdId);

  function fireInbound(envelope: PluginChannelEnvelope) {
    ipcMain.fire(ipcEvent.PLUGIN_MESSAGE_TO_MAIN, envelope);
  }

  return {
    ownerId,
    subscriberId,
    thirdId,
    ipcMain,
    broadcast,
    phases,
    getGate,
    wakePlugin,
    channel,
    ownerHandle,
    subscriberHandle,
    thirdHandle,
    fireInbound,
  };
}

describe("Guard — eventsExt.on (backend foreign event subscription)", () => {
  it("admits when subscriber phase is active", () => {
    const { ownerHandle, subscriberHandle, ownerId } = mutablePhaseSetup({
      subscriberAccess: [`events:plugin:${OWNER}/tick`],
    });

    const handler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/tick`, handler);

    ownerHandle.events.emit(`plugin:${ownerId}/tick`, { seq: 1 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith([{ seq: 1 }]);
  });

  it("admits when subscriber phase is loaded — dormant plugin can subscribe", () => {
    const { ownerHandle, subscriberHandle, ownerId, phases } =
      mutablePhaseSetup({
        subscriberAccess: [`events:plugin:${OWNER}/tick`],
      });
    phases[SUBSCRIBER] = "loaded";

    const handler = vi.fn();
    subscriberHandle.events.on(`plugin:${ownerId}/tick`, handler);

    ownerHandle.events.emit(`plugin:${ownerId}/tick`, { seq: 1 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("refuses when subscriber phase is deactivating — throws", () => {
    const { subscriberHandle, ownerId, phases } = mutablePhaseSetup({
      subscriberAccess: [`events:plugin:${OWNER}/tick`],
    });
    phases[SUBSCRIBER] = "deactivating";

    expect(() =>
      subscriberHandle.events.on(`plugin:${ownerId}/tick`, vi.fn())
    ).toThrow(/not accepting inbound messages/);
  });

  it("refuses when subscriber phase is undefined — throws", () => {
    const { subscriberHandle, ownerId, phases } = mutablePhaseSetup({
      subscriberAccess: [`events:plugin:${OWNER}/tick`],
    });
    delete (phases as Record<string, PluginPhase | undefined>)[SUBSCRIBER];

    expect(() =>
      subscriberHandle.events.on(`plugin:${ownerId}/tick`, vi.fn())
    ).toThrow(/not accepting inbound messages/);
  });
});

// The refuse cases below are enforced by the onInbound ENTRY guard. The
// event-subscribe case used to carry its own duplicate phase check; it was
// deleted as unreachable. Nothing here changed behaviour — these tests were
// always exercising the entry guard. Do not re-add an inner guard to make
// the name literal.
describe("Guard — event-subscribe (renderer-tier foreign subscription)", () => {
  it("admits when subscriber phase is active — subscription registers and receives events", () => {
    const {
      fireInbound,
      broadcast,
      ownerHandle: _ownerHandle,
      ownerId,
      subscriberId,
    } = mutablePhaseSetup({
      subscriberAccess: [`events:plugin:${OWNER}/tick`],
    });

    fireInbound({
      pluginId: subscriberId,
      message: { kind: "event-subscribe", key: `plugin:${ownerId}/tick` },
    });

    // Owner emits — subscriber should receive
    fireInbound({
      pluginId: ownerId,
      message: {
        kind: "event",
        key: `plugin:${ownerId}/tick`,
        payload: { seq: 1 },
      },
    });

    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === subscriberId &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames.length).toBeGreaterThanOrEqual(1);
  });

  it("refuses when subscriber phase is deactivating — subscription dropped", () => {
    const { fireInbound, broadcast, ownerId, subscriberId, phases } =
      mutablePhaseSetup({
        subscriberAccess: [`events:plugin:${OWNER}/tick`],
      });
    phases[SUBSCRIBER] = "deactivating";

    fireInbound({
      pluginId: subscriberId,
      message: { kind: "event-subscribe", key: `plugin:${ownerId}/tick` },
    });

    // Restore phase so owner's emit passes onInbound
    phases[SUBSCRIBER] = "active";
    broadcast.mockClear();

    fireInbound({
      pluginId: ownerId,
      message: {
        kind: "event",
        key: `plugin:${ownerId}/tick`,
        payload: { seq: 2 },
      },
    });

    // Subscriber should NOT have received the event (subscription was dropped)
    const subscriberFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === subscriberId &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(subscriberFrames).toHaveLength(0);
  });

  it("refuses when subscriber phase is undefined — subscription dropped", () => {
    const {
      fireInbound,
      broadcast,
      ownerId,
      phases: _phases,
    } = mutablePhaseSetup({
      subscriberAccess: [`events:plugin:${OWNER}/tick`],
    });

    fireInbound({
      pluginId: "@test/ghost",
      message: { kind: "event-subscribe", key: `plugin:${ownerId}/tick` },
    });

    broadcast.mockClear();

    fireInbound({
      pluginId: ownerId,
      message: {
        kind: "event",
        key: `plugin:${ownerId}/tick`,
        payload: { seq: 3 },
      },
    });

    // Ghost should NOT have received the event
    const ghostFrames = broadcast.mock.calls.filter(
      (c) =>
        c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
        (c[1] as PluginChannelEnvelope).pluginId === "@test/ghost" &&
        (c[1] as PluginChannelEnvelope).message.kind === "event"
    );
    expect(ghostFrames).toHaveLength(0);
  });
});
