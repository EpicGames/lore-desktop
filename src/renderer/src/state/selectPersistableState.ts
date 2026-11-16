// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// Kept out of statePersistor: that module imports the live store at module
// scope, which builds the whole app store on import (and hangs tests).

import type { SliceRepository } from "./slices/repositoriesSlice";
import type { RootState } from "./store";

export const selectPersistableState = (state: RootState) => ({
  global: {
    ...state.global,
    // Only a live org plugin may enable these sections (re-asserted via
    // org.setOrganizations on activation); a persisted `true` would show
    // empty sections forever after an uninstall.
    showOrgAndPersonalSections: false,
  },
  auth: state.auth,
  branches: {
    // The command-id maps point at this session's streams, like scanCommandId
    // below. A restored owner would defeat the fold's accept-when-unclaimed
    // fallback; a restored active id would be a stream nothing can retire,
    // leaving isListingBranches stuck; a restored pending map would drop every
    // event until the next dispatch.
    list: Object.fromEntries(
      Object.entries(state.branches.list).map(([id, repo]) => {
        const {
          branchListCommandIds: _cmd,
          activeBranchListCommandIds: _active,
          pendingBranchListCommandIds: _pending,
          ...coreRepo
        } = repo;
        return [id, coreRepo];
      })
    ),
  },
  users: state.users,
  servers: {
    list: state.servers.list,
    repositoriesCache: state.servers.repositoriesCache,
  },
  repositories: {
    list: Object.fromEntries(
      Object.entries(state.repositories.list)
        .filter(
          (entry): entry is [string, SliceRepository] => entry[1] !== undefined
        )
        .map(([id, repo]) => {
          // Recomputed each load/scan; don't persist (wasteful + risks staleness).
          // scanCommandId points at this session's worker, so a restored one is
          // dead and would give the banner a Stop that cancels nothing.
          // currentUserRequestId likewise names this session's lookup.
          // activeViewRules is re-read on every activating load, and the CLI
          // can change the view between sessions.
          const {
            statusFiles: _sf,
            ignoredPaths: _ip,
            outOfViewPaths: _ovp,
            activeViewRules: _avr,
            scanCommandId: _sc,
            currentUserRequestId: _cur,
            ...coreRepo
          } = repo;
          return [
            id,
            {
              ...coreRepo,
              statusFiles: [],
              ignoredPaths: [],
              outOfViewPaths: [],
            },
          ];
        })
    ),
    lastLoadedRepositoryHash: state.repositories.lastLoadedRepositoryHash,
    currentUserOrgName: state.repositories.currentUserOrgName,
    // Persisted so the list sorts right on first paint; a timestamp belongs to
    // a revision, so it can't go stale. Unresolved entries retry next launch.
    repoLastUpdated: Object.fromEntries(
      Object.entries(state.repositories.repoLastUpdated).filter(
        ([, entry]) => entry?.timestamp != null
      )
    ),
  },
  // staleBranches/selection/loading flags are all session-scoped; only the
  // fetched revision history is worth carrying across restarts.
  revisions: {
    list: state.revisions.list,
  },
  // SDK has no call reporting the active view (ref 25250); persist it or a
  // restart loses which named file was applied.
  repositoryView: state.repositoryView,
  // Carried whole (ref 25924): the interrupted-apply marker must survive a
  // quit. pendingViewApplyPersistMiddleware flushes it immediately, not on
  // this selector's usual 1s debounce.
  pendingViewApply: state.pendingViewApply,
  // Add more state partials here
});
