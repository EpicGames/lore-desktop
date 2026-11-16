// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The single PluginBridge factory, shared by both processes. The only
// difference between main and renderer is the transport implementations
// handed in as deps: main uses direct router/dispatcher/registry
// transports, renderer uses IPC-based ones.
//
// `denialLoggerFn` is the other asymmetry: only the main side is a trusted
// security boundary with access to electron-log, so only the main bridge
// passes it. Renderer-side grant denials still throw (fail-fast for
// the calling plugin) but don't duplicate the main-side audit log written
// by rendererBridgeServer when the IPC boundary is crossed.

import { type PluginBridge as SdkPluginBridge } from "@lore-vcs/desktop-plugins-sdk";

import {
  createCommandsNamespace,
  type CommandsTransport,
} from "./commandsNamespace";
import { createDataNamespace, type DataTransport } from "./dataNamespace";
import {
  createEventsNamespace,
  type EventsTransport,
  type PluginEventsExt,
} from "./eventsNamespace";
import { createLogNamespace, type LogTransport } from "./logNamespace";

import type { BridgeCommon } from "./types";

export interface CreateBridgeDeps {
  pluginId: string;
  log: LogTransport;
  commands: CommandsTransport;
  events: EventsTransport;
  // Both sides supply this: renderer backs it with the label registry +
  // action gate directly; main backs it with IPC to the renderer's registry.
  // When omitted (tests) the data stub throws on use.
  dataForPlugin?: DataTransport;
  // Transport for plugin-emitted occurrences (events.emit + subscriptions
  // to the plugin's own `plugin:<id>/*` keys). When omitted, emit throws
  // and own-key subscriptions fall through to the host events transport.
  pluginEventsExt?: PluginEventsExt;
}

export function createBridge(deps: CreateBridgeDeps): SdkPluginBridge {
  const { pluginId } = deps;
  let disposed = false;

  const common: BridgeCommon = {
    pluginId,
    isDisposed: () => disposed,
    guardDisposed(operation) {
      if (disposed) {
        throw new Error(
          `[${pluginId}] plugin bridge has been disposed; ${operation} after deactivate is not allowed`
        );
      }
    },
  };

  return {
    pluginId,
    log: createLogNamespace(common, deps.log),
    commands: createCommandsNamespace(common, deps.commands),
    events: createEventsNamespace(common, deps.events, deps.pluginEventsExt),
    data: createDataNamespace(common, deps.dataForPlugin),
    dispose() {
      disposed = true;
    },
  };
}
