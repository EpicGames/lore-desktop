// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../store";

// Prefers the org plugin's authv2-sourced identity over the Lore-auth-derived
// one: `repositories.currentUserOrgName` reflects whichever repo loaded last,
// while `orgs.currentUserOrgName` is a session-global fact — the right shape
// for classifying repos across a list that can span multiple servers.
//
// `organizations !== null` is the "plugin reported" signal, not an emptiness
// check (see orgsSlice.ts) — even a zero-org report wins over the fallback.
// No plugin installed → falls back to today's behavior, unchanged.
export function selectCurrentUserOrgName(state: RootState): string | null {
  if (state.orgs.organizations !== null) {
    return state.orgs.currentUserOrgName;
  }
  return state.repositories.currentUserOrgName;
}
