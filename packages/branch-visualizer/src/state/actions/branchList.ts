// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

import type {
  LoreBranchListEndEventData,
  LoreBranchListEntryEventData,
} from "@lore-vcs/sdk/types/events";

// Optional revisionBatchSize sizes the initial per-branch revision-history
// requests this branch list triggers; omitted keeps the built-in defaults.
export const branchListRequested = createAction(
  "branches/branchListRequested",
  (payload?: {
    revisionBatchSize?: number;
    remoteBranchesEnabled?: boolean;
  }) => ({
    payload,
  })
);

export const loreBranchListEnd = createAction<LoreBranchListEndEventData>(
  "branches/loreBranchListEnd"
);

export const branchInfoRequested = createAction<string>(
  "branches/branchInfoRequested"
);

export const revisionInfoRequested = createAction<{
  isCurrentRevision: boolean;
}>("branches/revisionInfoRequested");

export const cancelPendingBranchInfo = createAction<string>(
  "branches/cancelPendingBranchInfo"
);

export const branchMarkedRestorationPending = createAction<string>(
  "branches/branchMarkedRestorationPending"
);

export const branchArchiveResolutionPending = createAction<string>(
  "branches/branchArchiveResolutionPending"
);

export const branchCategoryResolved = createAction<string>(
  "branches/branchCategoryResolved"
);

export const remoteArchiveDetectionStarted = createAction<string[]>(
  "branches/remoteArchiveDetectionStarted"
);

export const remoteArchiveDetectionResolved = createAction<string>(
  "branches/remoteArchiveDetectionResolved"
);

export const unlistedBranchResolveRequested = createAction<{
  branchId: string;
  source: "list" | "target" | "view" | "notify";
}>("branches/unlistedBranchResolveRequested");

export const localOnlyBranchInfoRequested = createAction<{
  branchId: string;
  purpose: "refreshCommit" | "refreshPush" | "restore" | "archiveResolution";
  markerForced?: boolean;
  entry?: LoreBranchListEntryEventData;
}>("branches/localOnlyBranchInfoRequested");
