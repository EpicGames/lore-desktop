// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-side IPC handlers for the renderer-side PluginBridge. Forwards
// plugin:* channels to the command router, event dispatcher, and denial
// logger — the single enforcement point for namespace and access-grant
// gating.
//
// Identity is re-sealed at every handler: the pluginId from the envelope is
// looked up via getInstalledManifest, and the MANIFEST's access grants (not
// the envelope's) drive enforcement, so a renderer can't escalate by
// forging grants in the payload. Liveness is decided by the lifecycle
// phase oracle (acceptsInbound), not by activation state.

import {
  type LogLevel,
  type PluginManifest,
} from "@lore-vcs/desktop-plugins-sdk";
import { ipcEvent, PLUGIN_BRIDGE_INVOKE_CHANNELS } from "@shared/ipcEvents";
import { type AccessGate } from "@shared/plugins/accessGate";
import {
  acceptsInbound,
  type PluginPhase,
} from "@shared/plugins/pluginLifecycle";
import log from "electron-log";

import { emitPluginLog, isAllowedLogLevel } from "./logSanitizer";
import { makeLoggingGate } from "./makeLoggingGate";
import { createMainPluginPort } from "./pluginPort";
import { createPortBatcher, type PortBatcher } from "./portBatcher";

import type {
  ActivationEventBus,
  ActivationEventName,
} from "./activationEventBus";
import type { EventDispatcher } from "./eventDispatcher";
import type { IpcMain } from "electron";

export interface PluginBridgeHandle {
  pluginId: string;
  // Subscription disposers owned by this handle. Cleared on bridge dispose.
  eventSubscriptions: Record<string, () => void>;
  // WebContents id of the renderer that created this handle. Sender-pinning
  // rejects IPC from a webContents that didn't originate the bridge. In the
  // single-renderer setup this defends only against foreign webContents
  // (devtools, child windows), not plugins sharing one renderer process.
  webContentsId: number;
}

export interface RendererBridgeServerDeps {
  ipcMain: IpcMain;
  dispatcher: EventDispatcher;
  // Manifest for any installed (discovered + engine-valid) plugin, regardless
  // of activation state. Identity resolution uses this; liveness is decided
  // by getPhase + acceptsInbound.
  getInstalledManifest: (pluginId: string) => PluginManifest | undefined;
  // Lifecycle phase oracle — the single liveness signal.
  getPhase: (pluginId: string) => PluginPhase | undefined;
  // Fans a payload out to all renderer webContents; the renderer-side bridge
  // filters by pluginId.
  broadcastToRenderers: (channel: string, payload: unknown) => void;
  // The PLUGIN_ON_PAGE handler emits into this so `onPage:` plugins
  // lazy-activate the same way onCommand: does.
  eventBus: ActivationEventBus;
  // Demand-driven activation: the PLUGIN_ON_PAGE handler calls this to
  // wake a dormant plugin when its page route is entered.
  wakePlugin: (pluginId: string) => Promise<boolean>;
  // Per-plugin transport port, or null. The server routes lore/event traffic
  // through the port when present and falls back to broadcastToRenderers
  // otherwise — exactly one path delivers any given event.
  getPluginPort?: (pluginId: string) => Electron.MessagePortMain | null;
}

export interface RendererBridgeServer {
  disposeBridgeForPlugin(pluginId: string): void;
  shutdown(): void;
}

interface EventSubscribeEnvelope {
  pluginId: string;
  eventType: string;
}

interface EventUnsubscribeEnvelope {
  pluginId: string;
  subscriptionId: string;
}

interface LogEnvelope {
  pluginId: string;
  level: LogLevel;
  args: unknown[];
}

interface BridgeDisposeEnvelope {
  pluginId: string;
}

export function initRendererBridgeServer(
  deps: RendererBridgeServerDeps
): RendererBridgeServer {
  const {
    ipcMain,
    dispatcher,
    getInstalledManifest,
    getPhase,
    broadcastToRenderers,
    getPluginPort,
  } = deps;

  // Per-plugin batcher cache. Auto-created on first port-routed emit,
  // auto-cleaned when the port slot disappears. Tracks the MessagePortMain
  // identity so a re-activation with a fresh port produces a fresh batcher.
  const batchers: Record<
    string,
    { batcher: PortBatcher; messagePort: Electron.MessagePortMain }
  > = {};

  function getOrCreateBatcher(pluginId: string): PortBatcher | null {
    if (!getPluginPort) return null;
    const messagePort = getPluginPort(pluginId);
    if (!messagePort) {
      const stale = batchers[pluginId];
      if (stale) {
        try {
          stale.batcher.dispose();
        } catch {
          // intentionally empty
        }
        delete batchers[pluginId];
      }
      return null;
    }
    const cached = batchers[pluginId];
    if (cached && cached.messagePort === messagePort) {
      return cached.batcher;
    }
    if (cached) {
      try {
        cached.batcher.dispose();
      } catch {
        // intentionally empty
      }
    }
    const wrapper = createMainPluginPort(messagePort);
    const batcher = createPortBatcher(wrapper, { pluginId });
    batchers[pluginId] = { batcher, messagePort };
    return batcher;
  }

  // Null-prototype: keyed by the pluginId the renderer supplies, so a
  // prototype-named id must miss rather than resolve to a function.
  const handles: Record<string, PluginBridgeHandle> = Object.create(null);
  // Monotonic subscription id counter. Opaque to the renderer.
  let nextSubscriptionId = 1;

  // Per-plugin manifest-time gate cache. Built lazily from the manifest's
  // access grants so PLUGIN_EVENT_SUBSCRIBE works pre-activation (manifest-
  // derived, not activation-gated).
  const manifestGates: Record<string, AccessGate> = Object.create(null);

  function getManifestGate(
    pluginId: string,
    manifest: PluginManifest
  ): AccessGate {
    const cached = manifestGates[pluginId];
    if (cached) return cached;
    const gate = makeLoggingGate(pluginId, manifest.access);
    manifestGates[pluginId] = gate;
    return gate;
  }

  function getOrCreateHandle(
    pluginId: string,
    webContentsId: number
  ): PluginBridgeHandle {
    let handle = handles[pluginId];
    if (!handle) {
      handle = { pluginId, eventSubscriptions: {}, webContentsId };
      handles[pluginId] = handle;
    }
    return handle;
  }

  // Validate the envelope's pluginId and resolve to an installed manifest.
  // Throws if the plugin is unknown, not in an inbound-accepting phase, or
  // the envelope is malformed. Uses the lifecycle phase oracle
  // (acceptsInbound) as the single liveness signal — not activation state.
  //
  // Sender-pinning: rejects calls from a webContents that didn't create the
  // handle for the claimed pluginId, defending against foreign webContents
  // (devtools, child windows). It does NOT isolate plugins sharing one
  // renderer — that needs per-plugin process isolation (deferred).
  function resolveAddressable(
    pluginId: unknown,
    senderId?: number
  ): {
    pluginId: string;
    manifest: PluginManifest;
  } {
    if (typeof pluginId !== "string" || pluginId.length === 0) {
      throw new Error("[plugins] missing pluginId in IPC envelope");
    }
    const manifest = getInstalledManifest(pluginId);
    if (!manifest) {
      throw new Error(
        `[plugins] plugin "${pluginId}" is unknown; bridge IPC rejected`
      );
    }
    const phase = getPhase(pluginId);
    if (!acceptsInbound(phase)) {
      throw new Error(
        `[plugins] plugin "${pluginId}" is not addressable (phase=${phase ?? "none"}); bridge IPC rejected`
      );
    }
    if (typeof senderId === "number") {
      const handle = handles[pluginId];
      if (handle && handle.webContentsId !== senderId) {
        throw new Error(
          `[plugins] sender mismatch for "${pluginId}": expected webContents=${handle.webContentsId} got ${senderId}`
        );
      }
    }
    return { pluginId, manifest };
  }

  // Sender's webContents id, or undefined outside a real Electron event
  // (e.g. tests), which resolveAddressable treats as "no sender check".
  function senderIdOf(event: { sender?: { id?: number } }): number | undefined {
    return typeof event?.sender?.id === "number" ? event.sender.id : undefined;
  }

  ipcMain.handle(
    ipcEvent.PLUGIN_EVENT_SUBSCRIBE,
    async (event, envelope: EventSubscribeEnvelope) => {
      const senderId = senderIdOf(event);
      const { pluginId, manifest } = resolveAddressable(
        envelope?.pluginId,
        senderId
      );
      const handle = getOrCreateHandle(pluginId, senderId ?? -1);
      const subscriptionId = String(nextSubscriptionId++);

      // Build a manifest-time gate (cached per pluginId) so event
      // subscriptions work pre-activation. The gate enforces access grants.
      const gate = getManifestGate(pluginId, manifest);

      // Tag the broadcast with its owning subscription id: a plugin may
      // subscribe to the same event N times, and without subscription-level
      // addressing the renderer would fan N copies to N handlers (N^2).
      const disposer = dispatcher.subscribe(
        pluginId,
        gate,
        envelope.eventType,
        (payloads) => {
          // Iterate the dispatcher's pre-batched payloads and enqueue per
          // item, honouring the batcher's contract (single object per
          // enqueue, never an array); it coalesces them into one PortMessage.
          // Port path collapses per-subscription dispatch to per-eventType,
          // invisible to plugin authors. Fallback broadcast stays tagged with
          // subscriptionId so the renderer's per-subscription dispatch routes.
          const batcher = getOrCreateBatcher(pluginId);
          if (batcher) {
            for (const item of payloads) {
              try {
                batcher.enqueue(`event:${envelope.eventType}`, item);
              } catch (err) {
                log.warn(
                  `[plugins/transport] ${pluginId} batcher.enqueue threw on event:${envelope.eventType} (${
                    (err as Error).message
                  }); falling back to broadcast for this event`
                );
                broadcastToRenderers(ipcEvent.PLUGIN_EVENT_BROADCAST, {
                  pluginId,
                  eventType: envelope.eventType,
                  subscriptionId,
                  payloads: [item],
                });
              }
            }
            return;
          }
          broadcastToRenderers(ipcEvent.PLUGIN_EVENT_BROADCAST, {
            pluginId,
            eventType: envelope.eventType,
            subscriptionId,
            payloads,
          });
        }
      );

      handle.eventSubscriptions[subscriptionId] = () => disposer.dispose();
      return subscriptionId;
    }
  );

  ipcMain.handle(
    ipcEvent.PLUGIN_EVENT_UNSUBSCRIBE,
    async (_event, envelope: EventUnsubscribeEnvelope) => {
      if (typeof envelope?.pluginId !== "string") return;
      const handle = handles[envelope.pluginId];
      if (!handle) return;
      const disposer = handle.eventSubscriptions[envelope.subscriptionId];
      if (!disposer) return;
      delete handle.eventSubscriptions[envelope.subscriptionId];
      disposer();
    }
  );

  ipcMain.handle(ipcEvent.PLUGIN_LOG, async (_event, envelope: LogEnvelope) => {
    // Permissive: allow the line through even for an inactive plugin so late
    // lines from a mid-teardown plugin aren't lost. Require a string pluginId
    // for a meaningful prefix, and validate level against the allow-list so a
    // malformed renderer envelope never reaches electron-log.
    if (typeof envelope?.pluginId !== "string") return;
    if (!isAllowedLogLevel(envelope?.level)) {
      log.warn(
        `[plugins] PLUGIN_LOG rejected: unknown level ${JSON.stringify(
          envelope?.level
        )} from plugin ${envelope.pluginId}`
      );
      return;
    }
    const args = Array.isArray(envelope.args) ? envelope.args : [];
    emitPluginLog(envelope.pluginId, envelope.level, args);
  });

  ipcMain.handle(
    ipcEvent.PLUGIN_BRIDGE_DISPOSE,
    async (_event, envelope: BridgeDisposeEnvelope) => {
      if (typeof envelope?.pluginId !== "string") return;
      disposeBridgeForPlugin(envelope.pluginId);
    }
  );

  // Fired by the renderer's PluginPageRoute on route entry; emits into the
  // activation bus so `onPage:<pluginId>/<pageId>` plugins lazy-activate.
  // Unlike other handlers this does NOT require the plugin to be active (the
  // point is to trigger activation), and no identity re-resolution is needed
  // since the bus dispatches on the event string itself.
  interface OnPageEnvelope {
    pluginId: string;
    pageId: string;
  }

  ipcMain.handle(
    ipcEvent.PLUGIN_ON_PAGE,
    async (_event, envelope: OnPageEnvelope) => {
      if (typeof envelope?.pluginId !== "string" || !envelope.pluginId) return;
      if (typeof envelope?.pageId !== "string" || !envelope.pageId) return;

      // Resolve the id BEFORE either activation primitive fires.
      //
      // This handler owns TWO ways to activate a plugin — the bus emit and
      // wakePlugin — and only the second was ever gated. wakePlugin checks
      // exists / not-errored / has-a-main-entry internally, but the emit ran
      // first and unconditionally, so an arbitrary string could raise
      // `onPage:<anything>/<anything>` on the activation bus. That made it
      // the one grant-free activation path in a system where every other
      // path is gated — an ungated activation path in an otherwise fully-gated system.
      //
      // Identity is the whole check: `onPage:<id>/<page>` may be another
      // plugin's activation event, so a renderer-only plugin's page must
      // still raise it. wakePlugin's own has-a-backend refusal covers the
      // second primitive.
      //
      // Threat model (2026-08-21 trust decision): plugin authors
      // are internal/trusted and an unsigned plugin's backend is already
      // unrestricted Node in main, so forcing an activation is strictly
      // weaker than what any plugin can already do. This is hygiene, not a
      // malicious-plugin defence — do not harden it into one.
      if (!getInstalledManifest(envelope.pluginId)) {
        log.warn(
          `[plugins] PLUGIN_ON_PAGE ignored: pluginId=${envelope.pluginId} is not an installed plugin (pageId=${envelope.pageId})`
        );
        return;
      }

      deps.eventBus.emit(
        `onPage:${envelope.pluginId}/${envelope.pageId}` as ActivationEventName
      );
      // Demand-driven activation: wake the plugin if dormant. wakePlugin
      // re-checks the above and additionally refuses errored plugins and
      // backend-less ones, which is left to it deliberately — the bridge
      // server has no errored-plugin accessor among its deps, and an errored
      // plugin's bus event is inert because its activation cannot succeed
      // either. The catch is load-bearing: wakePlugin REJECTS on an
      // activation cycle, and an unhandled rejection here would be a
      // process-level warning for a refusal the caller cannot act on.
      void deps.wakePlugin(envelope.pluginId).catch(() => false);
    }
  );

  function disposeBridgeForPlugin(pluginId: string): void {
    const handle = handles[pluginId];
    if (handle) {
      for (const key of Object.keys(handle.eventSubscriptions)) {
        try {
          handle.eventSubscriptions[key]();
        } catch (e) {
          const err = e instanceof Error ? e : new Error(String(e));
          log.warn(
            `[plugins] disposeBridgeForPlugin(${pluginId}): subscription disposer threw: ${err.message}`
          );
        }
      }
      delete handles[pluginId];
    }
    // Flush + dispose the port batcher. flushNow drains pending payloads
    // through the still-open port BEFORE it closes, so the caller must run
    // this before the manager closes port1 (else the flush hits a dead port).
    const cachedBatcher = batchers[pluginId];
    if (cachedBatcher) {
      try {
        cachedBatcher.batcher.flushNow();
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        log.warn(
          `[plugins] disposeBridgeForPlugin(${pluginId}): batcher.flushNow threw: ${err.message}`
        );
      }
      try {
        cachedBatcher.batcher.dispose();
      } catch {
        // intentionally empty
      }
      delete batchers[pluginId];
    }
    delete manifestGates[pluginId];
  }

  function shutdown(): void {
    for (const pluginId of Object.keys(handles)) {
      disposeBridgeForPlugin(pluginId);
    }
    for (const id of Object.keys(manifestGates)) {
      delete manifestGates[id];
    }
    for (const channel of PLUGIN_BRIDGE_INVOKE_CHANNELS) {
      ipcMain.removeHandler(channel);
    }
  }

  return {
    disposeBridgeForPlugin,
    shutdown,
  };
}
