// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Boundary that translates host state-transition signals into the fixed
// plugin-facing event set via a single generic emit(type, payload).
//
// All host signals flow through the renderer-side hostEventBridgeMiddleware,
// which observes canonical Redux signals and fires emitHostEvent(type,
// payload). The only main-side caller is the HOST_EVENT_EMIT IPC handler.
//
// The onFirstRepositoryOpen latch fires on the first "repository.opened" in
// this instance's lifetime. State is per-instance; a new forwarder resets it.

import { hostEventKeys } from "@shared/hostEventKeys";
import log from "electron-log";

import type { EventDispatcher } from "./eventDispatcher";

// Compile-time exhaustiveness pairing now lives in the renderer aggregation
// file (hostContract.ts); this runtime Set is the authoritative allow-list.
export const KNOWN_EVENT_TYPES: ReadonlySet<string> = new Set(hostEventKeys);

export interface HostEventForwarder {
  emit(type: string, payload: unknown): void;
  shutdown(): void;
}

export interface HostEventForwarderDeps {
  dispatcher: EventDispatcher;
  // Fired on the first emit("repository.opened", …) for this instance, so
  // plugins declaring `app:repositoryOpened` activate on the first real
  // repository open and not on later opens.
  onFirstRepositoryOpen?: () => void;
}

export function initHostEventForwarder(
  deps: HostEventForwarderDeps
): HostEventForwarder {
  const { dispatcher, onFirstRepositoryOpen } = deps;
  let firstOpenFired = false;
  let shutdownCalled = false;

  function emit(type: string, payload: unknown): void {
    if (shutdownCalled) {
      // debug, not warn: host events keep arriving while the renderer winds
      // down, so this fires once per event at quit with nothing actionable.
      log.debug("[plugins] hostEventForwarder.emit called after shutdown");
      return;
    }
    if (!KNOWN_EVENT_TYPES.has(type)) {
      log.warn(
        `[plugins] hostEventForwarder.emit: unknown event type "${type}"`
      );
      return;
    }
    dispatcher.emit(type, payload);
    if (type === "repository.opened" && !firstOpenFired) {
      firstOpenFired = true;
      try {
        onFirstRepositoryOpen?.();
      } catch (e) {
        log.error(
          `[plugins] onFirstRepositoryOpen hook threw: ${(e as Error).message}`
        );
      }
    }
  }

  function shutdown(): void {
    shutdownCalled = true;
  }

  return { emit, shutdown };
}
