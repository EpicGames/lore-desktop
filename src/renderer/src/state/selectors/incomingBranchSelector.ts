// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

// What both the listings and a one-off `branch info` lookup can supply.
export type IncomingBranch = { name: string; latest: string };

/**
 * Selects the incoming branch being merged into the current branch.
 */
export const incomingBranchSelector = createSelector(
  [
    (state: RootState, repositoryId: string) =>
      repositoryId ? state.branches.list[repositoryId] : null,
    (state: RootState) => state.branches.mergingFromBranchName,
    (state: RootState, repositoryId: string) =>
      repositoryId ? state.branches.lookedUp?.[repositoryId] : undefined,
  ],
  (branches, mergingFromBranchName, lookedUp): IncomingBranch | null => {
    if (!mergingFromBranchName) return null;
    const fromLookup = () => lookedUp?.[mergingFromBranchName] ?? null;
    if (!branches) return fromLookup();

    // Check local branches first (more likely)
    const localBranch = Object.values(branches.local || {}).find(
      (b) => b.name === mergingFromBranchName
    );
    if (localBranch) return localBranch;

    const remoteBranch = Object.values(branches.remote || {}).find(
      (b) => b.name === mergingFromBranchName
    );
    return remoteBranch ?? fromLookup();
  }
);

/**
 * Formats the incoming branch as "branchName@shortRevision".
 * Returns null if no incoming branch is available.
 */
export const incomingBranchAtRevisionSelector = createSelector(
  [incomingBranchSelector],
  (incomingBranch): string | null => {
    if (!incomingBranch) return null;
    const shortRevision = incomingBranch.latest.slice(0, 7);
    return `${incomingBranch.name}@${shortRevision}`;
  }
);
