// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// PluginPort — transport abstraction for the per-plugin MessagePort between
// main and renderer. Each plugin gets its own dedicated port at activation,
// created on activate and disposed on deactivate. Post-dispose `postMessage`
// is a no-op on either end — late events drop silently rather than throw,
// matching `bridge.events.on` dispose semantics.
//
// Concrete implementations (main: MessagePortMain, renderer: MessagePort)
// live process-side. This file owns the contract.

import type { Disposable } from "./types";

export interface PluginPort {
  postMessage(payload: unknown): void;
  onMessage(handler: (payload: unknown) => void): Disposable;
  dispose(): void;
}

// PortMessage — the wire envelope produced by the main-side batcher and
// unwrapped by the renderer consumer.
//
// `payloads` is an array because the batcher coalesces same-tick emits to the
// same plugin/channel into one message. `payloads[i]` is one event object,
// never a nested array (that would mean the producer contract was violated).
//
// `channel` discriminates the destination handler list ("lore.event",
// "event:<eventType>", ...) without needing a new wire shape.
//
// `pluginId` is redundant with the per-plugin port but kept on the envelope so
// dev-mode logs can attribute traffic without threading the id separately.
export interface PortMessage {
  channel: string;
  payloads: unknown[];
  pluginId: string;
}
