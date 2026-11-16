// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Backward-compat shim. The renderer host-event-bridge middleware moved to
// RendererPluginRuntime.eventBridgeMiddleware; this factory stays for tests
// that exercise the middleware in isolation.

import { RendererPluginRuntime } from "./RendererPluginRuntime";

import type { Middleware } from "@reduxjs/toolkit";

// Each call produces an isolated middleware with its own binding context.
export function createHostEventBridgeMiddleware(): Middleware {
  const runtime = new RendererPluginRuntime({
    // The event-bridge middleware never calls IPC (it emits via
    // window.api.emitHostEvent), so a no-op shim satisfies the constructor.
    ipcRenderer: {
      invoke: () => Promise.resolve(undefined),
      send: () => {},
      on: () => {},
      off: () => {},
    },
  });
  return runtime.eventBridgeMiddleware;
}
