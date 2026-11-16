// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// LOG events are 30-60% of streamed IPC volume on small commands, and only the
// console renders them — except for the three cases below, where renderer logic
// parses a LOG to decide auth state. Main forwards those to the caller and
// drops the rest; the console view still receives the unfiltered stream.
//
// Both processes import these, so main's filter cannot drift from what the
// renderer reads. New renderer logic that reads a LOG must be added here too.

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// Matches ANY gRPC transport LOG, not just the auth probe's. authResult.ts
// infers "silently authless" from the absence of one, so narrowing this breaks
// that inference — at the cost of every transport LOG still crossing IPC.
export function isGrpcTransportLog(event: LoreEvent): boolean {
  return (
    event.tag === LoreEventTag.LOG &&
    !!event.data.location?.startsWith("lore_transport::grpc")
  );
}

// repositoryStatus reports a missing token as a LOG, not a status code.
export function isNotAuthenticatedLog(event: LoreEvent): boolean {
  return (
    event.tag === LoreEventTag.LOG &&
    event.data.location === "lorecore::error" &&
    // Optional-chained: runs inside the batcher flush, where a throw kills the
    // whole batch rather than just this check.
    !!event.data.message?.toLowerCase().includes("not authenticated")
  );
}

export function isCallerRelevantEvent(event: LoreEvent): boolean {
  if (event.tag !== LoreEventTag.LOG) return true;
  return (
    // Main synthesizes the command's errorMessage from this one.
    event.data.level === LoreLogLevel.ERROR ||
    isGrpcTransportLog(event) ||
    isNotAuthenticatedLog(event)
  );
}
