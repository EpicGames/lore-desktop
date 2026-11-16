// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  type Middleware,
  type MiddlewareAPI,
  type UnknownAction,
} from "@reduxjs/toolkit";

import { hydrateState } from "../actions/hydrateState";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreResolveRepoLastUpdated } from "../actions/loreResolveRepoLastUpdated";
import {
  getRepositoryEntryKey,
  setRepoLastUpdated,
} from "../slices/repositoriesSlice";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../store";

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

// revisionLocal is the effective head across the app and advances on commit;
// fall back to the current revision when it's unset or zero.
function resolveFromRepo(
  storeApi: MiddlewareAPI<AppDispatch, RootState>,
  repo: SliceRepository
) {
  if (!repo.repositoryPath) return;

  const { revisionLocal, revision } = repo.statusRevision ?? {};
  const rawHead =
    revisionLocal && revisionLocal !== ZERO_HASH ? revisionLocal : revision;
  const head = !rawHead || rawHead === ZERO_HASH ? "" : rawHead;
  const entryKey = getRepositoryEntryKey(repo);

  // loreLoadRepository.fulfilled fires on every stage and watcher tick, but
  // only commit/sync/switch move the head; skip the rest instead of re-asking.
  const resolved = storeApi.getState().repositories.repoLastUpdated[entryKey];
  if (resolved?.revision === head) return;

  // No usable head (never opened, or no commits): resolve to null so the cell
  // falls back to "—" instead of holding its skeleton forever.
  if (!head) {
    storeApi.dispatch(
      setRepoLastUpdated({ entryKey, timestamp: null, revision: "" })
    );
    return;
  }

  storeApi.dispatch(
    loreResolveRepoLastUpdated({
      entryKey,
      repositoryPath: repo.repositoryPath,
      revision: head,
    })
  );
}

export const repoLastUpdatedMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) =>
  (next) =>
  (unknownAction) => {
    next(unknownAction);

    const action = unknownAction as UnknownAction;

    if (loreLoadRepository.fulfilled.match(action)) {
      resolveFromRepo(storeApi, action.payload as SliceRepository);
      return;
    }

    // Persisted entries already carry their head revision, so startup needs no
    // extra branchList/status calls.
    if (hydrateState.match(action)) {
      const state = storeApi.getState();

      for (const repo of Object.values(state.repositories.list)) {
        if (!repo) continue;
        resolveFromRepo(storeApi, repo);
      }
    }
  };
