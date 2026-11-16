// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

import type {
  LoreEvent,
  LoreFilterExcludeEvent,
} from "@lore-vcs/sdk/types/events";

// FILTER_EXCLUDE fires for both .loreignore/.urcignore matches and
// view-excluded paths; `reason` is the only signal telling them apart
// (true = view, false = ignore — Core source, not FFI docs, which are stale).
// Centralised here so the two call sites (load, scan) can't drift on it.
export const classifyFilterExcludeEvent = (
  event: LoreEvent
): { path: string; isOutOfView: boolean } | null => {
  if (event.tag !== LoreEventTag.FILTER_EXCLUDE) return null;
  const { path, reason } = (event as LoreFilterExcludeEvent).data;
  if (typeof path !== "string" || path.length === 0) return null;
  return { path, isOutOfView: reason === true };
};
