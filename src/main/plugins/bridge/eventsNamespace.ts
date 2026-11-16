// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Composes the `events` namespace. The factory enforces the disposal
// contract; the transport supplies subscribe — main side calls into the
// EventDispatcher, renderer side fails fast, both gate host-event
// subscriptions against the plugin's access grants.
//
// Plugin-emitted occurrences (`plugin:<id>/<key>`) bypass the host pipeline:
// `on` for any `plugin:`-prefixed key routes through the optional ext
// transport (own keys need no grant; foreign keys are gate-checked by the
// ext implementation); `emit` takes a BARE key and auto-prefixes
// `plugin:<self>/` so spoofing another plugin's prefix is structurally
// impossible.

import type { BridgeCommon } from "./types";
import type { Disposable, PluginBridge } from "@lore-vcs/desktop-plugins-sdk";

// Generic over the payload type so the namespace below is checked against
// every SDK overload; each transport owns the assertion that delivered
// payloads match the subscriber's type.
export interface EventsTransport {
  subscribe<P>(eventType: string, handler: (payloads: P[]) => void): Disposable;
}

export interface PluginEventsExt {
  // fullKey is already `plugin:<id>/<key>`-prefixed.
  on<P>(fullKey: string, cb: (payloads: P[]) => void): Disposable;
  // The caller passes the FULL auto-prefixed `plugin:<self>/<bareKey>` key.
  emit(key: string, payload: unknown): void;
}

const PLUGIN_KEY_PREFIX = "plugin:";

export function createEventsNamespace(
  common: BridgeCommon,
  transport: EventsTransport,
  ext?: PluginEventsExt
): PluginBridge["events"] {
  const ownPrefix = `${PLUGIN_KEY_PREFIX}${common.pluginId}/`;
  return {
    on<P>(key: string, cb: (payloads: P[]) => void): Disposable {
      common.guardDisposed("events.on");
      // Any plugin-prefixed key (own or foreign) routes through the ext
      // transport. Own keys are implicitly allowed; foreign keys are
      // gate-checked by the ext implementation.
      if (ext && key.startsWith(PLUGIN_KEY_PREFIX)) {
        return ext.on(key, cb);
      }
      return transport.subscribe(key, cb);
    },
    // Bare-key emit: the host auto-prefixes `plugin:<self>/` so a plugin
    // can never emit under another plugin's prefix — spoofing is
    // structurally impossible. A pre-prefixed key is rejected rather than
    // double-prefixed; the likely mistake is passing the fully-qualified
    // shape that `on` accepts.
    emit(key: string, payload: unknown): void {
      common.guardDisposed("events.emit");
      if (!ext) {
        throw new Error(
          `[plugins] events.emit transport is not attached (pluginId=${common.pluginId})`
        );
      }
      if (key.startsWith(PLUGIN_KEY_PREFIX)) {
        throw new TypeError(
          `events.emit(): key "${key}" must be a bare key, received a "plugin:"-prefixed key. ` +
            `The host adds the "plugin:${common.pluginId}/" prefix automatically. ` +
            `events.emit takes a bare key (e.g. "myEvent"), unlike events.on which accepts fully-qualified keys.`
        );
      }
      const fullKey = `${ownPrefix}${key}`;
      ext.emit(fullKey, payload);
    },
  };
}
