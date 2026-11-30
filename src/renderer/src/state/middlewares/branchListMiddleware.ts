// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  isAnyOf,
  type Middleware,
  type MiddlewareAPI,
  type UnknownAction,
} from "@reduxjs/toolkit";

import { loreBranchArchive } from "../actions/loreBranchArchive";
import { loreBranchCreate } from "../actions/loreBranchCreate";
import { loreBranchList } from "../actions/loreBranchList";
import { loreBranchListArchived } from "../actions/loreBranchListArchived";
import { loreBranchMerge } from "../actions/loreBranchMerge";
import { loreBranchPush } from "../actions/loreBranchPush";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreRevisionCommit } from "../actions/loreRevisionCommit";
import { loreRevisionSync } from "../actions/loreRevisionSync";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositorySelector,
} from "../selectors/lastLoadedRepositorySelector";
import { loreBranchListEnd } from "../slices/branchesSlice";
import {
  getRepositoryEntryKey,
  type SliceRepository,
} from "../slices/repositoriesSlice";

import type { AppDispatch, RootState } from "../store";

// Collect the set of live branch ids (local + remote) for a repository.
// Returns null when the repository or its lastFetchedBranchesIds is absent,
// which signals an initial load where no prior baseline exists.
function liveBranchIds(
  state: RootState,
  repositoryId: string
): Set<string> | null {
  const repo = state.branches.list[repositoryId];
  if (!repo || !repo.lastFetchedBranchesIds) return null;
  const ids = new Set<string>();
  for (const id of Object.keys(repo.local)) ids.add(id);
  for (const id of Object.keys(repo.remote)) ids.add(id);
  return ids;
}

function repositoryById(
  state: RootState,
  repositoryId: string
): SliceRepository | null {
  // A stale Missing clone shares its id with a live re-clone; prefer the
  // loaded entry since main refuses a branch list for any other path.
  const loaded = lastLoadedRepositorySelector(state);
  if (loaded && loaded.id === repositoryId) return loaded;
  for (const repo of Object.values(state.repositories.list)) {
    if (repo && repo.id === repositoryId) return repo;
  }
  return null;
}

export const branchListMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  // Session-scoped, not derived from the persisted repositories.list — on a
  // cold start that read every repo as already-open, so the equally-persisted
  // branch list was never reconciled.
  const refreshedRepositoryKeys: Record<string, true> = Object.create(null);

  return (next) => async (unknownAction) => {
    const action = unknownAction as UnknownAction;

    // Keyed per repo so a second repo opened this session still refreshes.
    // activate:false imports fulfil for a repo that isn't the active one, so
    // counting them would refresh an unchanged branch set.
    const loadedAction = loreLoadRepository.fulfilled.match(action)
      ? (action as ReturnType<typeof loreLoadRepository.fulfilled>)
      : null;
    const loadedRepositoryKey =
      loadedAction && loadedAction.meta.arg.activate !== false
        ? getRepositoryEntryKey(loadedAction.payload)
        : null;

    // Snapshot live branch ids before the reducer prunes. Null when the repo
    // has no prior baseline (initial load) — no diff is possible or wanted.
    let prevIds: Set<string> | null = null;
    let branchListEndRepoId: string | null = null;
    if (loreBranchListEnd.match(action)) {
      branchListEndRepoId = action.payload.metadata.repositoryId;
      prevIds = liveBranchIds(storeApi.getState(), branchListEndRepoId);
    }

    next(action);

    // An aborted refresh (repo switch/close) gives the repo's turn back, or it
    // stays unreconciled all session. Genuine failures keep the marker to
    // avoid a retry loop; mutations, sync and manual Reload still refresh.
    if (
      loreBranchList.rejected.match(action) &&
      action.error?.name === "AbortError"
    ) {
      delete refreshedRepositoryKeys[
        getRepositoryEntryKey({
          repositoryPath: action.meta.arg.path,
        } as SliceRepository)
      ];
    }

    // Archived is the complement of live: whenever a branch id disappears from
    // the live set, the archived tombstone list may have gained one. This
    // single condition covers local archive, remote archive pulled by sync, and
    // third-party deletions — without enumerating every cause.
    // Only for the loaded repository: an in-flight list for the previous one
    // can end after a switch, and main refuses a branchList for any repository
    // but the loaded one. Its tombstones catch up on the next shrink seen while
    // it is loaded again, since the archived fetch returns the full list.
    if (
      prevIds &&
      branchListEndRepoId &&
      branchListEndRepoId ===
        lastLoadedRepositoryIdSelector(storeApi.getState())
    ) {
      const nextIds = liveBranchIds(storeApi.getState(), branchListEndRepoId);
      if (nextIds) {
        let shrank = false;
        for (const id of prevIds) {
          if (!nextIds.has(id)) {
            shrank = true;
            break;
          }
        }
        if (shrank) {
          const targetRepository = repositoryById(
            storeApi.getState(),
            branchListEndRepoId
          );
          if (targetRepository) {
            storeApi.dispatch(
              loreBranchListArchived({
                repositoryId: targetRepository.id,
                path: targetRepository.repositoryPath,
                force: true,
              })
            );
          }
        }
      }
    }

    // Refresh only when a branch entry can change; a session's first load
    // reconciles a rehydrated list. Switch/fs-change/stage leave entries untouched.
    const isFirstLoadThisSession =
      loadedRepositoryKey !== null &&
      !refreshedRepositoryKeys[loadedRepositoryKey];

    // Rejected too: a failed create can still have created the branch
    // (BRANCH_CREATE lands before later steps fail). The id comes from the
    // action because the user may have switched repos while it was in flight.
    const createdRepositoryId =
      loreBranchCreate.fulfilled.match(action) ||
      loreBranchCreate.rejected.match(action)
        ? action.meta.arg.repositoryId
        : null;

    // A commit moves the branch tip (or creates the branch in an empty repo);
    // Branch Explorer only sees new revisions through the listed tip.
    const isCommit = loreRevisionCommit.fulfilled.match(action);
    const targetRepositoryId = isCommit
      ? action.meta.arg.repositoryId
      : createdRepositoryId;

    if (
      isFirstLoadThisSession ||
      createdRepositoryId !== null ||
      isCommit ||
      isAnyOf(
        loreBranchArchive.fulfilled.match,
        loreBranchMerge.fulfilled.match,
        loreBranchPush.fulfilled.match,
        loreRevisionSync.fulfilled.match
      )(action)
    ) {
      const repository = targetRepositoryId
        ? repositoryById(storeApi.getState(), targetRepositoryId)
        : lastLoadedRepositorySelector(storeApi.getState());
      if (repository) {
        // Set before dispatch so a load landing mid-stream cannot start a
        // second overlapping `force` refresh.
        refreshedRepositoryKeys[getRepositoryEntryKey(repository)] = true;
        storeApi.dispatch(
          loreBranchList({
            repositoryId: repository.id,
            path: repository.repositoryPath,
            force: true,
            background: true,
          })
        );
      }
    }
  };
};
