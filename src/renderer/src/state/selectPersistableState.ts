// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// Kept out of statePersistor: that module imports the live store at module
// scope, which builds the whole app store on import (and hangs tests).

import type { SliceRepository } from "./slices/repositoriesSlice";
import type { RootState } from "./store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export const savedBranchIds = (
  ...lists: (Record<string, unknown> | undefined)[]
): Record<string, true> => {
  const ids: Record<string, true> = Object.create(null);
  for (const list of lists) {
    for (const id of Object.keys(list ?? {})) ids[id] = true;
  }
  return ids;
};

// Saves the chain only up to the nearest ancestor that is itself saved; the
// live listing brings the full chain back. Restored entries reach plugins
// before the first relist, so stopping at an archived or otherwise unsaved
// parent would leave the branch with no ancestor until then.
export const trimBranchStacks = (
  entries: Record<string, LoreBranchListEntryEventData>,
  savedIds: Record<string, true>
): Record<string, LoreBranchListEntryEventData> =>
  Object.fromEntries(
    Object.entries(entries).map(([id, entry]) => {
      if (!Array.isArray(entry.stack)) return [id, { ...entry, stack: [] }];
      const nearestSaved = entry.stack.findIndex(
        (point) => point.branch in savedIds
      );
      return [
        id,
        {
          ...entry,
          stack:
            nearestSaved === -1
              ? entry.stack
              : entry.stack.slice(0, nearestSaved + 1),
        },
      ];
    })
  );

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
    // Session-only: restored stream ids would drop events or leave isListingBranches
    // stuck, and restored listStatus would claim listings that never ran.
    list: Object.fromEntries(
      Object.entries(state.branches.list).map(([id, repo]) => {
        const {
          branchListCommandIds: _cmd,
          activeBranchListCommandIds: _active,
          pendingBranchListCommandIds: _pending,
          listStatus: _status,
          recentRemoteIds: _recent,
          recentlyArchivedRemoteIds: _archived,
          savedRemoteListIsBaseline: _baseline,
          ...coreRepo
        } = repo;
        const savedIds = savedBranchIds(coreRepo.local, coreRepo.remote);
        return [
          id,
          {
            ...coreRepo,
            local: trimBranchStacks(coreRepo.local, savedIds),
            remote: trimBranchStacks(coreRepo.remote, savedIds),
          },
        ];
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
  // revisions is not saved: it grew to most of the row and every save froze
  // main. Each reader loads history from Lore when the cache is empty.
  // SDK has no call reporting the active view (ref 25250); persist it or a
  // restart loses which named file was applied.
  repositoryView: state.repositoryView,
  // Carried whole (ref 25924): the interrupted-apply marker must survive a
  // quit. pendingViewApplyPersistMiddleware flushes it immediately, not on
  // this selector's usual 1s debounce.
  pendingViewApply: state.pendingViewApply,
  // Add more state partials here
});
