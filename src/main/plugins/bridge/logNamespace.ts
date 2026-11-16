// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Composes the `log` method. The transport decides where logs end up:
// electron-log directly on main, or an IPC to a main-side emitter on the
// renderer.

import type { BridgeCommon } from "./types";
import type { LogLevel, PluginBridge } from "@lore-vcs/desktop-plugins-sdk";

export interface LogTransport {
  emit(level: LogLevel, args: readonly unknown[]): void;
}

export function createLogNamespace(
  common: BridgeCommon,
  transport: LogTransport
): PluginBridge["log"] {
  return (level: LogLevel, args: unknown[]): void => {
    common.guardDisposed("logging");
    transport.emit(level, args);
  };
}
