// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  createSelector,
  type Middleware,
  type MiddlewareAPI,
} from "@reduxjs/toolkit";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import {
  currentRepositoryFileCountSelector,
  lastLoadedRepositoryBranchListSelector,
  lastLoadedRepositoryLocalBranchesSelector,
  lastLoadedRepositoryRemoteBranchesSelector,
  lastLoadedRepositoryStatusRevisionSelector,
} from "../selectors/lastLoadedRepositorySelector";

import type { AppDispatch, RootState } from "../store";
import type { RepositoryContextPayload } from "@shared/observability";

type RepositoryContext = Omit<RepositoryContextPayload, "kind">;

const CONTEXT_KEYS = ["fileCount", "headRevision", "branchCount"] as const;

// Values are restored from disk, so a malformed one is treated as unknown.
const finiteOrUndefined = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

// Every branch, whatever the branch filter shows: the bucket describes the
// repository, not the view. Personal branches stay out, as in the branch list.
const repositoryBranchCountSelector = createSelector(
  [
    lastLoadedRepositoryLocalBranchesSelector,
    lastLoadedRepositoryRemoteBranchesSelector,
  ],
  (local, remote): number => {
    const ids: Record<string, true> = Object.create(null);
    for (const branches of [local, remote]) {
      for (const branch of Object.values(branches ?? {})) {
        if (branch.category !== "personal") ids[branch.id] = true;
      }
    }
    return Object.keys(ids).length;
  }
);

function readContext(state: RootState): RepositoryContext {
  const branchList = lastLoadedRepositoryBranchListSelector(state);
  // A list mid-stream grows batch by batch; counting it would send once per
  // batch. Only a settled, complete list gives a count worth recording.
  const branchListSettled =
    !!branchList?.hasCompletedBranchList && !branchList.isListingBranches;

  return {
    fileCount: finiteOrUndefined(currentRepositoryFileCountSelector(state)),
    headRevision: finiteOrUndefined(
      lastLoadedRepositoryStatusRevisionSelector(state)?.revisionNumber
    ),
    branchCount: branchListSettled
      ? repositoryBranchCountSelector(state)
      : undefined,
  };
}

// Counts only: paths, names and ids never leave the renderer through here.
export const observabilityContextMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  // Per store rather than module-level, so each store (and test) starts clean.
  const lastSent: RepositoryContext = {};
  let repositoryLoaded = false;

  return (next) => (action) => {
    const result = next(action);

    if (loreLoadRepository.fulfilled.match(action)) repositoryLoaded = true;
    if (!repositoryLoaded) return result;

    // Older preloads and tests have no recordObservability.
    if (!window.api?.recordObservability) return result;

    const context = readContext(storeApi.getState());
    const changed = CONTEXT_KEYS.some(
      (key) => context[key] !== undefined && context[key] !== lastSent[key]
    );
    if (!changed) return result;

    const payload: RepositoryContextPayload = { kind: "repositoryContext" };
    for (const key of CONTEXT_KEYS) {
      const value = context[key];
      if (value === undefined) continue;
      payload[key] = value;
      lastSent[key] = value;
    }

    try {
      window.api.recordObservability(payload);
    } catch {
      // Observability is best-effort.
    }
    return result;
  };
};
