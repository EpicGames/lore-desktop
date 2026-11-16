// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Single source of truth for plugin lifecycle phases. Replaces gate-presence
// as the liveness signal: the gate is now authorization-only (check grants),
// and this module decides what each phase permits.
//
// `loaded` deliberately accepts inbound so a dormant plugin can be woken by
// data-get or cross-plugin call without requiring a gate to exist
// first. The gate is minted at load time for authorization, but its
// presence/absence no longer implies liveness.

export type PluginPhase =
  | "loaded" // Phase A done: module required, register() run. Dormant but addressable.
  | "activating" // inside activate(): gate minted, activate() in flight
  | "active" // activate() resolved
  | "deactivating" // teardown started, deactivate() may still be running
  | "dead"; // shutdown / uninstalled

// Returns true for phases that accept inbound messages (loaded, activating,
// active). An unknown/undefined phase (plugin not installed) returns false.
export function acceptsInbound(phase: PluginPhase | undefined): boolean {
  return phase === "loaded" || phase === "activating" || phase === "active";
}

// Returns true for phases that may pull host store data from the renderer
// (activating, active). Differs from `acceptsInbound` because a dormant
// ("loaded") plugin has no bridge and no legitimate reason to pull store
// data — it is only addressable for *inbound* wake-up messages. The
// "deactivating" phase is excluded to preserve the inbound-blocking
// property during teardown.
export function mayAccessStore(phase: PluginPhase | undefined): boolean {
  return phase === "activating" || phase === "active";
}
