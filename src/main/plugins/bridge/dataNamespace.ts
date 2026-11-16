// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Composes the `data` namespace. The factory enforces the disposal
// contract; the transport supplies get/on — main side backs it with IPC
// to the renderer's label registry, renderer side backs it directly.
// When no transport is supplied (test paths) the stub rejects/throws on
// use.

import type { BridgeCommon } from "./types";
import type { Disposable, PluginBridge } from "@lore-vcs/desktop-plugins-sdk";

// `get` is generic so the namespace below is checked against every SDK
// overload; the transport owns the assertion that the value matches.
export interface DataTransport {
  get<V>(key: string, args?: unknown): Promise<V>;
  on(key: string, cbOrArgs: unknown, cb?: unknown): Disposable;
}

export function createDataNamespace(
  common: BridgeCommon,
  transport?: DataTransport
): PluginBridge["data"] {
  // Disposal guard takes precedence over missing-transport: "you're calling
  // a dead bridge" is more actionable than "transport not attached".
  return {
    get<V>(key: string, args?: unknown): Promise<V> {
      if (common.isDisposed()) {
        return Promise.reject(
          new Error(
            `[${common.pluginId}] plugin bridge has been disposed; data.get after deactivate is not allowed`
          )
        );
      }
      if (!transport) {
        return Promise.reject(
          new Error(
            `[plugins] bridge.data transport is not attached (pluginId=${common.pluginId})`
          )
        );
      }
      return transport.get<V>(key, args);
    },
    on(key: string, cbOrArgs: unknown, cb?: unknown): Disposable {
      common.guardDisposed("data.on");
      if (!transport) {
        throw new Error(
          `[plugins] bridge.data transport is not attached (pluginId=${common.pluginId})`
        );
      }
      return transport.on(key, cbOrArgs, cb);
    },
  };
}
