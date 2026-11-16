// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Composes the `commands` namespace. The factory enforces the disposal
// contract; the transport supplies call/stream — main side routes through
// the 4-tier startRun, renderer side routes renderer-domain commands
// in-process and everything else over the plugin channel.

import type { BridgeCommon } from "./types";
import type {
  CommandCallOptions,
  PluginBridge,
  StreamCallbacks,
  StreamHandle,
} from "@lore-vcs/desktop-plugins-sdk";

// Generic over the item/result type so the namespace below is checked
// against every SDK overload; each transport owns the assertion that its
// wire value matches the caller's type.
export interface CommandsTransport {
  // Each process provides its own routing impl; omitted in test paths.
  stream?<I>(
    key: string,
    args: unknown,
    cbs?: StreamCallbacks<I>
  ): StreamHandle;
  call?<R>(key: string, args: unknown, opts?: CommandCallOptions): Promise<R>;
}

export function createCommandsNamespace(
  common: BridgeCommon,
  transport: CommandsTransport
): PluginBridge["commands"] {
  return {
    stream<I>(
      key: string,
      args: unknown,
      cbs?: StreamCallbacks<I>
    ): StreamHandle {
      common.guardDisposed("commands.stream");
      if (!transport.stream) {
        throw new Error(
          `[plugins] commands.stream transport is not attached (pluginId=${common.pluginId})`
        );
      }
      return transport.stream(key, args, cbs);
    },
    call<R>(key: string, args: unknown, opts?: CommandCallOptions): Promise<R> {
      if (common.isDisposed()) {
        return Promise.reject(
          new Error(
            `[${common.pluginId}] plugin bridge has been disposed; commands.call after deactivate is not allowed`
          )
        );
      }
      if (!transport.call) {
        return Promise.reject(
          new Error(
            `[plugins] commands.call transport is not attached (pluginId=${common.pluginId})`
          )
        );
      }
      return transport.call<R>(key, args, opts);
    },
  };
}
