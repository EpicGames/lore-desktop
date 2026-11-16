// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host-internal context PluginPageHost provides so PluginPageRoute can
// register/unregister keep-alive pages. Not re-exported through
// @lore-vcs/desktop-plugins-sdk — plugin authors opt in only via the `keepAlive` option
// in provide().

import { createContext, useContext } from "react";

import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";

// One registered keep-alive page — enough state for the host to mount
// PluginSurfaceRenderer without re-reading the contributions slice.
export interface KeepAliveEntry {
  readonly pluginId: string;
  readonly pageId: string;
  readonly entry: ContributionEntry;
}

// Which entry is visible is not part of this contract; it is router-derived.
export interface PluginPageHostContextValue {
  // Idempotent so Strict Mode's double effect-invoke can't duplicate entries.
  register(routeKey: string, entry: KeepAliveEntry): void;
  unregister(routeKey: string): void;
}

// Sentinel returned when no PluginPageHost sits above the consumer. Reads
// (hook calls) don't throw — legacy callers never touch keep-alive. Writes
// throw to catch the real mis-wiring: a route opting into keep-alive with
// no host mounted above it.
const MISSING_HOST_SENTINEL: PluginPageHostContextValue = {
  register: () => {
    throw new Error(
      "[plugins] usePluginPageHost: register called outside <PluginPageHost />"
    );
  },
  unregister: () => {
    throw new Error(
      "[plugins] usePluginPageHost: unregister called outside <PluginPageHost />"
    );
  },
};

export const PluginPageHostContext = createContext<PluginPageHostContextValue>(
  MISSING_HOST_SENTINEL
);

export function usePluginPageHost(): PluginPageHostContextValue {
  return useContext(PluginPageHostContext);
}
