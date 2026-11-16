// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Backward-compat shim: the bridge-registry middleware and its state moved
// to RendererPluginRuntime. Action constants and payload types are still
// re-exported here for callsites that imported them before the move.

import {
  PLUGIN_ACTIVATED_ACTION,
  PLUGIN_DEACTIVATED_ACTION,
  __peekActiveRendererPluginRuntimeForTests,
  __resetRendererPluginRuntimeForTests,
  getRendererPluginRuntime,
  type PluginAccessAnnouncePayload,
  type PluginActivatedPayload,
  type PluginDeactivatedPayload,
} from "../../plugins/RendererPluginRuntime";

import type { AppStore } from "../store";
import type { Middleware } from "@reduxjs/toolkit";

export { PLUGIN_ACTIVATED_ACTION, PLUGIN_DEACTIVATED_ACTION };
export type {
  PluginAccessAnnouncePayload,
  PluginActivatedPayload,
  PluginDeactivatedPayload,
};

// Installs the IPC listeners lazily on the first action so callers that
// don't go through runtime.start() (notably unit tests) still get them.
export function initPluginBridgeRegistryMiddleware(): Middleware {
  const runtime = getRendererPluginRuntime();
  let installed = false;
  return (storeApi) => (next) => (action) => {
    if (!installed) {
      installed = true;
      runtime.installBridgeRegistryIpcListenersForLegacyFactory(storeApi);
    }
    return runtime.bridgeRegistryMiddleware(storeApi)(next)(action);
  };
}

// Backward-compat: delegates to runtime.bindStore for callsites (e.g.
// tests) that still call setBridgeStore.
export function setBridgeStore(store: AppStore): void {
  getRendererPluginRuntime().bindStore(store);
}

// Test-only — wipes the runtime singleton so the next init builds a fresh
// one against the latest mock IPC (tests rotate the mock per beforeEach).
export function __resetPluginPortMiddlewareForTests(): void {
  // Drain instance state first so lingering timers don't fire stale
  // closures if a caller holds a runtime reference across the reset.
  const existing = __peekActiveRendererPluginRuntimeForTests();
  existing?.__resetPluginPortMiddlewareForTests();
  __resetRendererPluginRuntimeForTests();
}
