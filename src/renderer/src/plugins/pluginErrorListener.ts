// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Installs window-level listeners for async errors bubbling out of plugin
// surface subtrees. React error boundaries only catch render-phase throws;
// async bugs inside effects / promises escape them and would otherwise
// surface as unattributed renderer warnings.
//
// Attribution is best-effort: we log the active-surface registry alongside
// the error so a grep finds the candidate plugins. PluginSurfaceRenderer
// populates the registry at mount and removes its entry at unmount.

import log from "electron-log";

interface ActivePluginSurface {
  readonly pluginId: string;
  readonly surfaceId: string;
}

let installed = false;
// Retained so the test reset can detach them; otherwise repeated resets
// stack duplicate window handlers and inflate log-call counts.
let attachedErrorHandler: ((e: ErrorEvent) => void) | null = null;
let attachedRejectionHandler: ((e: PromiseRejectionEvent) => void) | null =
  null;
// Null-prototype: the key is built from a plugin id + surface id, both
// user-controlled, so a prototype-named key must miss rather than hit.
const activeSurfaces: Record<string, ActivePluginSurface> = Object.create(null);

export function registerActivePluginSurface(
  key: string,
  pluginId: string,
  surfaceId: string
): void {
  activeSurfaces[key] = { pluginId, surfaceId };
  ensureInstalled();
}

export function unregisterActivePluginSurface(key: string): void {
  delete activeSurfaces[key];
}

function snapshotActive(): ActivePluginSurface[] {
  return Object.values(activeSurfaces);
}

// Well-known browser diagnostics that surface as global `error` events but
// aren't actionable. Skipping them stops false-positive plugin attributions.
//
// "ResizeObserver loop ..." fires when a ResizeObserver callback triggers
// more layout notifications than the browser delivers in one frame. The
// browser recovers next frame; every modern web app hits it, so blaming a
// plugin surface is wrong.
const BENIGN_ERROR_PATTERNS: readonly RegExp[] = [/^ResizeObserver loop /];

function isBenignBrowserDiagnostic(message: string | undefined): boolean {
  if (!message) return false;
  return BENIGN_ERROR_PATTERNS.some((re) => re.test(message));
}

function ensureInstalled(): void {
  if (installed) return;
  if (typeof window === "undefined") return;
  installed = true;
  attachedErrorHandler = (e: ErrorEvent) => {
    if (isBenignBrowserDiagnostic(e.message)) return;
    log.warn(
      "[plugin-ui] async error:",
      e.error?.stack ?? e.message,
      "active surfaces:",
      snapshotActive()
    );
  };
  attachedRejectionHandler = (e: PromiseRejectionEvent) => {
    log.warn(
      "[plugin-ui] unhandled rejection:",
      e.reason,
      "active surfaces:",
      snapshotActive()
    );
  };
  window.addEventListener("error", attachedErrorHandler);
  window.addEventListener("unhandledrejection", attachedRejectionHandler);
}

// Test-only — detaches the window listeners, clears the registry, and resets
// the installed flag. Without the removeEventListener pair, repeated
// reset-then-reinstall cycles stack duplicate handlers and inflate log counts.
export function __resetPluginErrorListenerForTests(): void {
  if (typeof window !== "undefined") {
    if (attachedErrorHandler) {
      window.removeEventListener("error", attachedErrorHandler);
    }
    if (attachedRejectionHandler) {
      window.removeEventListener(
        "unhandledrejection",
        attachedRejectionHandler
      );
    }
  }
  attachedErrorHandler = null;
  attachedRejectionHandler = null;
  installed = false;
  for (const key of Object.keys(activeSurfaces)) {
    delete activeSurfaces[key];
  }
}
