// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-side IPC client for bridge.data.*, built on the shared
// createMainSideIpcClient factory for get (request/reply). Subscriptions
// use a separate PLUGIN_STORE_EMIT listener keyed by subscriptionId.
// Mirrors mainRepositoryClient's pattern. (Channel names keep the
// PLUGIN_STORE_* prefix — the transport predates the data facade.)

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

import { createMainSideIpcClient } from "./runtime/createMainSideIpcClient";

import type { DataTransport } from "./bridge/dataNamespace";
import type { Disposable } from "@lore-vcs/desktop-plugins-sdk";
import type { AccessGate } from "@shared/plugins/accessGate";
import type { BrowserWindow, IpcMain, IpcMainEvent } from "electron";

const REQUEST_TIMEOUT_MS = 30_000;

interface SubscriptionEntry {
  cb: (value: unknown) => void;
  // The subscribe envelope, retained so we can re-drive it when the renderer
  // signals its store listener is ready (eager activation sends the initial
  // subscribe before the renderer attaches, and Electron drops it).
  subscribeBody: Record<string, unknown>;
  timeoutMessage: string;
  // True once any subscribe invoke (initial or re-driven) got a reply;
  // a later timeout of the dropped initial send is then benign.
  established: boolean;
}

export interface MainStoreClientHandle {
  // Build a per-plugin data transport backed by IPC to the renderer.
  createDataForPlugin(pluginId: string, gate: AccessGate): DataTransport;
  // Tear down all subscriptions created by `createDataForPlugin` for this
  // plugin. Each disposed subscription sends the same fire-and-forget
  // unsubscribe the manual dispose() path sends. Idempotent.
  disposeDataForPlugin(pluginId: string): void;
  // Signal that the renderer has acknowledged this plugin's activation
  // (gate built + bridge registered). Resolves the per-plugin readiness
  // barrier so queued store invokes can proceed.
  markPluginReady(pluginId: string): void;
  // Clear the readiness state for a plugin (on deactivation). The next
  // activation will re-create the barrier lazily.
  resetPluginReady(pluginId: string): void;
  shutdown(): void;
}

export function attachMainStoreClient(
  ipcMain: IpcMain,
  mainWindow: BrowserWindow
): MainStoreClientHandle {
  const client = createMainSideIpcClient({
    ipcMain,
    mainWindow,
    invokeChannel: ipcEvent.PLUGIN_STORE_INVOKE,
    replyChannel: ipcEvent.PLUGIN_STORE_REPLY,
    label: "mainStoreClient",
    timeoutMs: REQUEST_TIMEOUT_MS,
  });

  let nextSubId = 1;
  const subscriptions: Record<string, SubscriptionEntry> = Object.create(null);
  // Per-plugin index: pluginId → set of subscriptionIds owned by that plugin.
  // Enables bulk teardown on deactivation without scanning the full map.
  const pluginSubscriptions: Record<string, Set<string>> = Object.create(null);
  // Single listener for all subscription value pushes from the renderer.
  const emitHandler = (_event: IpcMainEvent | unknown, payload: unknown) => {
    const env = payload as
      | { subscriptionId?: string; value?: unknown }
      | null
      | undefined;
    if (!env || typeof env.subscriptionId !== "string") return;
    const entry = subscriptions[env.subscriptionId];
    if (!entry) return;
    try {
      entry.cb(env.value);
    } catch (e) {
      log.warn(
        `[plugins] mainStoreClient subscription callback threw: ${(e as Error).message}`
      );
    }
  };
  ipcMain.on(ipcEvent.PLUGIN_STORE_EMIT, emitHandler);

  // Re-drive every outstanding subscription. The renderer's subscribe handler
  // is idempotent per subscriptionId (it disposes any prior disposable), so a
  // duplicate re-send when the initial one DID land is harmless.
  // Torn-down plugins need no special handling: disposeDataForPlugin removes
  // their entries from `subscriptions`, so the loop naturally skips them.
  // (A previous tornDownPlugins marker was removed because it was never
  // cleared on reactivation, permanently excluding reactivated plugins.)
  const readyHandler = () => {
    for (const entry of Object.values(subscriptions)) {
      void client
        .invoke(entry.subscribeBody, { timeoutMessage: entry.timeoutMessage })
        .then(() => {
          entry.established = true;
        })
        .catch((err) => {
          log.warn(
            `[plugins] mainStoreClient re-drive subscribe failed: ${(err as Error).message}`
          );
        });
    }
  };
  ipcMain.on(ipcEvent.PLUGIN_STORE_RENDERER_READY, readyHandler);

  let attached = true;

  // -- per-plugin readiness barrier ---------------------------------------
  // The renderer's authoritative store gate (pluginGates) registers on
  // PLUGIN_ACTIVATED, which lands AFTER activate() returns. Backends
  // legitimately do data ops during activation (wake-on-call), so main
  // must hold store invokes until the renderer acks — without carrying
  // authorization in any envelope (ref 22809 principle).
  interface ReadinessSlot {
    promise: Promise<void>;
    resolve: () => void;
  }
  const readiness: Record<string, ReadinessSlot> = Object.create(null);

  function ensureReadinessSlot(pluginId: string): ReadinessSlot {
    if (!readiness[pluginId]) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => {
        resolve = r;
      });
      readiness[pluginId] = { promise, resolve };
    }
    return readiness[pluginId];
  }

  function awaitReadiness(pluginId: string, label: string): Promise<void> {
    const slot = ensureReadinessSlot(pluginId);
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(
          new Error(
            `bridge.data.get("${label}") timed out waiting for the renderer to register plugin ${pluginId} after ${REQUEST_TIMEOUT_MS}ms`
          )
        );
      }, REQUEST_TIMEOUT_MS);
      void slot.promise.then(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });
    });
  }

  function markPluginReady(pluginId: string): void {
    ensureReadinessSlot(pluginId).resolve();
  }

  function resetPluginReady(pluginId: string): void {
    // Resolve — not reject — so any in-flight awaitReadiness proceeds
    // immediately to client.invoke(), which fails fast with the renderer's
    // own "plugin not active" denial. In normal deactivation, PLUGIN_DEACTIVATED
    // is broadcast before this call; in load-failure, this call precedes the
    // broadcast but the barrier is typically already resolved by the activation
    // ack, so the resolve is a no-op. Rejecting would require a new error type
    // and catch path to distinguish "deactivated" from "never ready".
    readiness[pluginId]?.resolve();
    delete readiness[pluginId];
  }

  function createDataForPlugin(
    pluginId: string,
    gate: AccessGate
  ): DataTransport {
    function invokeGet<V>(label: string, args?: unknown): Promise<V> {
      // Gate denial must be synchronous/immediate — never wait on readiness.
      try {
        gate.check("data", label);
      } catch (err) {
        return Promise.reject(err);
      }
      // Unverifiable: the renderer's reply is structured-cloned IPC data; the
      // caller's V comes from the SDK contract for this label.
      return awaitReadiness(pluginId, label).then(
        () =>
          client.invoke(
            { op: "get", pluginId, label, args },
            {
              timeoutMessage: `bridge.data.get("${label}") timed out waiting for renderer reply after ${REQUEST_TIMEOUT_MS}ms`,
            }
          ) as Promise<V>
      );
    }

    function invokeSubscribe(
      label: string,
      args: unknown,
      cb: (value: unknown) => void
    ): Disposable {
      // Throws GrantDenied synchronously when the label is not granted.
      gate.check("data", label);
      const subscriptionId = `store-sub-${nextSubId++}`;
      const subscribeBody: Record<string, unknown> = {
        op: "subscribe",
        pluginId,
        label,
        subscriptionId,
      };
      // Only include args in the envelope when present, so argument-less
      // subscriptions remain wire-compatible with the existing protocol.
      if (args !== undefined) {
        subscribeBody["args"] = args;
      }
      const timeoutMessage = `bridge.data.on("${label}") subscribe timed out after ${REQUEST_TIMEOUT_MS}ms`;
      const entry: SubscriptionEntry = {
        cb,
        subscribeBody,
        timeoutMessage,
        established: false,
      };
      subscriptions[subscriptionId] = entry;
      const pluginSet = (pluginSubscriptions[pluginId] ??= new Set());
      pluginSet.add(subscriptionId);

      // Defer the subscribe send until the renderer has acknowledged this
      // plugin's activation (readiness barrier). If disposed before ready,
      // skip the send entirely.
      let disposed = false;
      void ensureReadinessSlot(pluginId)
        .promise.then(() => {
          if (disposed) return;
          return client
            .invoke(subscribeBody, { timeoutMessage })
            .then(() => {
              entry.established = true;
            })
            .catch((err) => {
              if (entry.established) {
                log.debug(
                  `[plugins] mainStoreClient initial subscribe for ${pluginId}/${label} superseded by re-drive`
                );
                return;
              }
              log.warn(
                `[plugins] mainStoreClient subscribe failed for ${pluginId}/${label}: ${(err as Error).message}`
              );
            });
        })
        .catch(() => {
          // Readiness promise never rejects, but guard defensively.
        });
      return {
        dispose() {
          if (disposed) return;
          disposed = true;
          delete subscriptions[subscriptionId];
          pluginSubscriptions[pluginId]?.delete(subscriptionId);
          if (!attached) return;
          // Fire-and-forget unsubscribe.
          void client
            .invoke(
              { op: "unsubscribe", pluginId, subscriptionId },
              {
                timeoutMessage: `bridge.data unsubscribe timed out after ${REQUEST_TIMEOUT_MS}ms`,
              }
            )
            .catch(() => {
              // Benign — renderer may already be gone.
            });
        },
      };
    }

    return {
      get<V>(key: string, args?: unknown): Promise<V> {
        return invokeGet<V>(key, args);
      },

      on(
        key: string,
        cbOrArgs: ((value: unknown) => void) | unknown,
        cbParam?: (value: unknown) => void
      ) {
        // Disambiguate: on(key, cb) vs on(key, args, cb).
        let args: unknown;
        let cb: (value: unknown) => void;
        if (typeof cbOrArgs === "function") {
          args = undefined;
          cb = cbOrArgs as (v: unknown) => void;
        } else {
          if (typeof cbParam !== "function") {
            throw new TypeError(
              `data.on(): callback for key "${key}" must be a function, received ${typeof cbParam}`
            );
          }
          args = cbOrArgs;
          cb = cbParam;
        }
        return invokeSubscribe(String(key), args, cb);
      },
    };
  }

  // Tear down every subscription owned by `pluginId`. Mirrors the manual
  // dispose() path: removes the entry, sends fire-and-forget unsubscribe so
  // the renderer registry releases its listener. Idempotent — safe to call
  // after the author already disposed individual subscriptions, or twice.
  function disposeDataForPlugin(pluginId: string): void {
    const ids = pluginSubscriptions[pluginId];
    if (!ids) return;
    for (const subscriptionId of ids) {
      // Entry may already be gone if the author called dispose() manually.
      if (!subscriptions[subscriptionId]) continue;
      delete subscriptions[subscriptionId];
      if (!attached) continue;
      void client
        .invoke(
          { op: "unsubscribe", pluginId, subscriptionId },
          {
            timeoutMessage: `bridge.data unsubscribe timed out after ${REQUEST_TIMEOUT_MS}ms`,
          }
        )
        .catch(() => {
          // Benign — renderer may already be gone.
        });
    }
    delete pluginSubscriptions[pluginId];
  }

  function shutdown(): void {
    if (!attached) return;
    attached = false;
    ipcMain.removeListener(ipcEvent.PLUGIN_STORE_EMIT, emitHandler);
    ipcMain.removeListener(ipcEvent.PLUGIN_STORE_RENDERER_READY, readyHandler);
    // Clear all subscription entries.
    for (const key of Object.keys(subscriptions)) {
      delete subscriptions[key];
    }
    client.shutdown();
  }

  return {
    createDataForPlugin,
    disposeDataForPlugin,
    markPluginReady,
    resetPluginReady,
    shutdown,
  };
}
