// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lore-event tag + branch-location codes the visualizer's ipcMiddleware
// dispatches on (`payload.event.tag === LoreEventTag.*`). These are sourced
// DIRECTLY from `@lore-vcs/sdk/types/enums` — the same enum the in-process
// branch-visualizer is built against — so they can never drift from the
// consumer. Tags must track the upstream enum; hardcoding drifts silently
// across SDK versions (e.g. REVISION_HISTORY_ENTRY 158 → 165).

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";

export const COMPLETE_TAG = LoreEventTag.COMPLETE;
export const METADATA_TAG = LoreEventTag.METADATA;
export const AUTH_USER_INFO_TAG = LoreEventTag.AUTH_USER_INFO;
export const BRANCH_LIST_BEGIN_TAG = LoreEventTag.BRANCH_LIST_BEGIN;
export const BRANCH_LIST_ENTRY_TAG = LoreEventTag.BRANCH_LIST_ENTRY;
export const BRANCH_LIST_END_TAG = LoreEventTag.BRANCH_LIST_END;
export const BRANCH_INFO_TAG = LoreEventTag.BRANCH_INFO;
export const REVISION_INFO_TAG = LoreEventTag.REVISION_INFO;
export const REVISION_HISTORY_ENTRY_TAG = LoreEventTag.REVISION_HISTORY_ENTRY;

export const LOCATION_LOCAL = LoreBranchLocation.LOCAL;
export const LOCATION_REMOTE = LoreBranchLocation.REMOTE;

export type LocationCode = typeof LOCATION_LOCAL | typeof LOCATION_REMOTE;

// Channel name the visualizer's IpcProvider subscribes to for lore events.
export const LORE_EVENT_CHANNEL = "lore:event";

// Channel name the visualizer's IpcProvider subscribes to for host-level
// "platform" events — filter toggles, branch-switched/created/pushed
// notifications, language changes, focus-revision requests.
export const PLATFORM_EVENT_CHANNEL = "platform:event";
