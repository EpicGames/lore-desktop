// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Structural view of the per-plugin bridge. The host owns the concrete
// implementation; the SDK can't import from src/main (wrong boundary), so
// this restates the shape. Divergence surfaces as a TS error where the host
// seeds the bridge into SDK-consuming code.
import type { PluginData } from "./data";
import type { LogLevel, PluginCommandsNamespace, PluginEvents } from "./types";

export interface PluginBridge {
  readonly pluginId: string;
  log(level: LogLevel, args: unknown[]): void;
  commands: PluginCommandsNamespace;
  // Typed over the HostEvents map so event names autocomplete and payloads
  // are typed. The manifest `events` declaration still gates host keys at
  // runtime; own `plugin:<id>/*` keys need no declaration.
  events: PluginEvents;
  // Host-curated data reads (replay-1 subscriptions).
  data: PluginData;
  dispose(): void;
}
