// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import {
  createSlice,
  isAnyOf,
  isDraft,
  original,
  prepareAutoBatched,
} from "@reduxjs/toolkit";
import { isEqual } from "radash";

import { loreBranchArchive } from "../actions/loreBranchArchive";
import { loreBranchCreate } from "../actions/loreBranchCreate";
import { loreBranchList } from "../actions/loreBranchList";
import { loreBranchMerge } from "../actions/loreBranchMerge";
import { loreBranchMergeAbort } from "../actions/loreBranchMergeAbort";
import { loreBranchPush } from "../actions/loreBranchPush";
import { loreBranchSwitch } from "../actions/loreBranchSwitch";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreRevisionCommit } from "../actions/loreRevisionCommit";
import { repositoryStateRemoved } from "../actions/repositoryState";

import type { BranchListMetadata } from "../actions/loreBranchList";
import type { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { CorrelatedEvent, CorrelatedEvents } from "@shared/invoke";

export interface IInitialStateType {
  path: string | null;
  list: {
    [repositoryId: string]: {
      local: Record<string, LoreBranchListEntryEventData>;
      remote: Record<string, LoreBranchListEntryEventData>;
      isListingBranches: boolean;
      // A complete list has been stored at least once for this repo. Consumers
      // (repository.branches) report "not loaded yet" until it's set, so a cold
      // cache isn't mistaken for an empty repo. Persisted with the list.
      hasCompletedBranchList?: boolean;
      // This is used to track fetched branches, while we update existing ones
      // so that we can delete the ones not existing anymore from the in-memory lists
      lastFetchedBranchesIds?: { local: string[]; remote: string[] };
      // commandId of the stream folding into each location. Streams can
      // overlap (branchListMiddleware refetches with force:true, bypassing
      // in-flight dedup); correlated by repositoryId alone, the older stream's
      // END would prune against the newer one's part-filled
      // lastFetchedBranchesIds and delete branches not yet re-sent. Latest
      // BEGIN takes ownership; events from any other stream are dropped.
      branchListCommandIds?: { local?: string; remote?: string };
      // commandId of the stream still delivering each location — set on BEGIN,
      // cleared on its END or its own settlement. The list is never settled
      // while one remains. Session-only (see selectPersistableState).
      activeBranchListCommandIds?: { local?: string; remote?: string };
      // requestIds (= commandIds) of loreBranchList dispatches not yet settled.
      // A stream's events can land after its thunk settled (a graceful cancel
      // keeps streaming; the invoke reply can beat BEGIN), so events from any
      // other command are dropped. Session-only (see selectPersistableState).
      pendingBranchListCommandIds?: Record<string, true>;
    };
  };
  selectedBranchId: string | null;
  _previousSelectedBranchId: string | null;
  // The switch owning selectedBranchId/_previousSelectedBranchId; overlapping
  // switches settle out of order, so only this one may revert the selection.
  switchRequestId: string | null;
  // Resolved target of a switch no status read has corroborated yet. A read
  // that observes the repository before the SDK's branch pointer catches up
  // still reports the pre-switch branch, and loreLoadRepository.fulfilled would
  // stomp selectedBranchId back to it. Scoped by repositoryId and one-shot, so
  // opening another repo or an out-of-band branch change is never mistaken for
  // that one raced read.
  // TODO: Remove if resolveOnComplete (loreBranchSwitch.ts) proves to close
  // the race on its own (ref 22009).
  pendingSwitch: { repositoryId: string; branchId: string } | null;
  createBranchError: string | null;
  isSwitchingBranch: boolean;
  isMergingBranch: boolean;
  expectedConflictsCount: number | null;
  isPushingBranch: boolean;
  mergingFromBranchName: string | null;
  // requestIds of status loads dispatched after the merge settled — the only
  // reads guaranteed to see the post-merge tree, so the only ones allowed to
  // release the merge gate (isMergingBranch). Null while no settled merge
  // awaits its refresh. Session-only: selectPersistableState persists
  // branches.list exclusively.
  mergeReleaseCandidates: { [requestId: string]: true } | null;
  // By repositoryId then branch name (null-prototype). Archived rows stay in
  // `list` until the refetch prunes them; that prune drives the tombstone refresh.
  archivingBranches?: {
    [repositoryId: string]: Record<string, ArchivingBranch>;
  };
}

export interface ArchivingBranch {
  requestId: string;
  // "pending" disables the row; "archived" hides it until refreshRequestId (the
  // first branch list dispatched after success) settles.
  status: "pending" | "archived";
  refreshRequestId?: string;
}

export const initialState: IInitialStateType = {
  path: null,
  list: {},
  selectedBranchId: null,
  _previousSelectedBranchId: null,
  switchRequestId: null,
  pendingSwitch: null,
  createBranchError: null,
  isSwitchingBranch: false,
  isMergingBranch: false,
  expectedConflictsCount: null,
  isPushingBranch: false,
  mergingFromBranchName: null,
  mergeReleaseCandidates: null,
  archivingBranches: {},
};

type BranchListRepoState = IInitialStateType["list"][string];

// No map means no dispatch was seen for this repository this session (e.g.
// preloaded or rehydrated state), so there is nothing to judge the event by.
function isFromPendingBranchList(
  repo: BranchListRepoState | undefined,
  commandId: string
): boolean {
  const pending = repo?.pendingBranchListCommandIds;
  return !pending || pending[commandId] === true;
}

function hasBranchNamed(
  repo: BranchListRepoState | undefined,
  name: string
): boolean {
  if (!repo) return false;
  const named = (b: LoreBranchListEntryEventData) => b.name === name;
  return (
    Object.values(repo.local).some(named) ||
    Object.values(repo.remote).some(named)
  );
}

// Releases entries only on a list that proves the outcome: the branch is gone,
// or this request streamed a fresh list that still has it. A rejection, cache
// hit or joined stream leaves the stale row, so the entry waits for the next list.
function settleArchivingEntries(
  state: IInitialStateType,
  repositoryId: string,
  requestId: string,
  fulfilled: boolean
) {
  const archiving = state.archivingBranches?.[repositoryId];
  if (!archiving) return;
  const repo = state.list[repositoryId];
  const owners = repo?.branchListCommandIds;
  const streamed = owners?.local === requestId || owners?.remote === requestId;
  for (const name of Object.keys(archiving)) {
    const entry = archiving[name];
    if (entry.refreshRequestId !== requestId) continue;
    if (fulfilled && (streamed || !hasBranchNamed(repo, name))) {
      delete archiving[name];
    } else {
      delete entry.refreshRequestId;
    }
  }
}

const branchesSlice = createSlice({
  name: "branchesSlice",
  initialState,
  reducers: {
    setCreateBranchError: (state, action: PayloadAction<string | null>) => {
      state.createBranchError = action.payload;
    },
    loreBranchListBegin: (
      state,
      action: PayloadAction<
        CorrelatedEvent<
          LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
          BranchListMetadata
        >
      >
    ) => {
      const { commandId, event, metadata } = action.payload;
      if (!event) return;
      if (
        !isFromPendingBranchList(state.list[metadata.repositoryId], commandId)
      ) {
        return;
      }

      const repo =
        state.list[metadata.repositoryId] ??
        (state.list[metadata.repositoryId] = {
          local: {},
          remote: {},
          isListingBranches: false,
        });

      const loc =
        event.data.location === LoreBranchLocation.LOCAL ? "local" : "remote";

      // Latest BEGIN owns this location, so an older overlapping stream stops
      // contributing to the accumulator this one is about to fill. Out-of-order
      // BEGINs leave the older stream owning; safe because END prunes only its
      // own stream's accumulator. The residual is an owner cancelled before its
      // END (closing or switching repository cancels branchList) — the other
      // stream's entries and END are dropped and the list stays unrefreshed
      // until the next trigger.
      repo.branchListCommandIds ??= {};
      repo.branchListCommandIds[loc] = commandId;

      repo.activeBranchListCommandIds ??= {};
      repo.activeBranchListCommandIds[loc] = commandId;
      // A cache-served settlement can land between a forced dispatch's pending
      // and this BEGIN, finding nothing active and opening the gate.
      repo.isListingBranches = true;

      repo.lastFetchedBranchesIds ??= { local: [], remote: [] };
      repo.lastFetchedBranchesIds[loc] = [];
    },
    // One action per IPC flush rather than per branch, so a 600-branch list
    // costs one middleware pass and one immer draft.
    loreBranchListEntries: {
      prepare:
        prepareAutoBatched<
          CorrelatedEvents<
            LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
            BranchListMetadata
          >
        >(),
      reducer: (
        state,
        action: PayloadAction<
          CorrelatedEvents<
            LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
            BranchListMetadata
          >
        >
      ) => {
        const { commandId, events, metadata } = action.payload;
        // Tombstones surface only via repository.archivedBranches(), never the
        // live slice or the visualizer shim. Filtered before the repo entry is
        // materialized so an all-archived batch leaves the slice untouched.
        const live = events?.filter((event) => !event.data.archived) ?? [];
        if (live.length === 0) return;
        if (
          !isFromPendingBranchList(state.list[metadata.repositoryId], commandId)
        ) {
          return;
        }

        const branchesList =
          state.list[metadata.repositoryId] ??
          (state.list[metadata.repositoryId] = {
            local: {},
            remote: {},
            isListingBranches: false,
          });
        branchesList.lastFetchedBranchesIds ??= { local: [], remote: [] };

        // Indexed once per batch; scanning the array per entry made ingest
        // quadratic (~225k compares at 672 branches). The stored field stays an
        // array because the slice is JSON-persisted.
        const seen: Record<string, true> = Object.create(null);
        for (const key of ["local", "remote"] as const) {
          for (const id of branchesList.lastFetchedBranchesIds[key]) {
            seen[`${key}:${id}`] = true;
          }
        }

        for (const event of live) {
          const loc =
            event.data.location === LoreBranchLocation.LOCAL
              ? "local"
              : "remote";

          // Checked per event, not per batch: a stream can carry both locations
          // and may own one of them while a newer stream owns the other. An
          // unset owner means no BEGIN was seen for this location, so accept
          // rather than silently dropping the only stream there is.
          const owner = branchesList.branchListCommandIds?.[loc];
          if (owner && owner !== commandId) continue;

          const branchId = event.data.id;

          // Keep an unchanged entry's object: assigning an equal copy would
          // give the location map a new identity, and every branch selector
          // would copy, filter and re-sort the whole list for nothing.
          const locationMap = branchesList[loc];
          // A map this batch just created is plain, not a draft.
          const previous = (
            isDraft(locationMap) ? original(locationMap) : locationMap
          )?.[branchId];
          if (!previous || !isEqual(previous, event.data)) {
            branchesList[loc][branchId] = event.data;
          }
          const seenKey = `${loc}:${branchId}`;
          if (!seen[seenKey]) {
            seen[seenKey] = true;
            branchesList.lastFetchedBranchesIds[loc].push(branchId);
          }
        }
      },
    },
    loreBranchListEnd: (
      state,
      action: PayloadAction<
        CorrelatedEvent<
          LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
          BranchListMetadata
        >
      >
    ) => {
      const { commandId, event, metadata } = action.payload;
      if (!event) return;

      const branchesList = state.list[metadata.repositoryId];
      if (!branchesList || !branchesList.lastFetchedBranchesIds) {
        return;
      }
      if (!isFromPendingBranchList(branchesList, commandId)) return;

      const loc =
        event.data.location === LoreBranchLocation.LOCAL ? "local" : "remote";

      // The destructive step: pruning against another stream's part-filled
      // accumulator is what deletes branches wholesale. A superseded stream's
      // END is dropped; the owner's own END still prunes.
      const owner = branchesList.branchListCommandIds?.[loc];
      if (owner && owner !== commandId) return;

      if (branchesList.activeBranchListCommandIds?.[loc] === commandId) {
        delete branchesList.activeBranchListCommandIds[loc];
      }

      // Indexed once, not scanned per branch — the same quadratic as the entry
      // reducer, over every known branch.
      const fetched: Record<string, true> = Object.create(null);
      for (const id of branchesList.lastFetchedBranchesIds[loc] || []) {
        fetched[id] = true;
      }

      // Remove branches not fetched this round
      Object.keys(branchesList[loc]).forEach((id) => {
        if (!fetched[id]) {
          delete branchesList[loc][id];
        }
      });

      return state;
    },
    setSwitchingBranch: (state, action: PayloadAction<boolean>) => {
      state.isSwitchingBranch = action.payload;
    },
    setMergingBranch: (
      state,
      action: PayloadAction<{
        isMerging: boolean;
        expectedConflictsCount?: number;
      }>
    ) => {
      state.isMergingBranch = action.payload.isMerging;
      state.expectedConflictsCount =
        action.payload.expectedConflictsCount ?? null;
      // A fresh merge hasn't settled yet; candidates open on merge.fulfilled.
      state.mergeReleaseCandidates = null;
    },
    setMergingFromBranchName: (state, action: PayloadAction<string | null>) => {
      state.mergingFromBranchName = action.payload;
    },
  },
  extraReducers(builder) {
    builder.addCase(repositoryStateRemoved, (state, action) => {
      delete state.list[action.payload.repositoryId];
      delete state.archivingBranches?.[action.payload.repositoryId];
    });
    builder.addMatcher(loreBranchList.pending.match, (state, action) => {
      const { repositoryId } = action.meta.arg;
      state.list[repositoryId] ??= {
        local: {},
        remote: {},
        isListingBranches: true,
      };
      state.list[repositoryId].isListingBranches = true;
      state.list[repositoryId].pendingBranchListCommandIds ??= {};
      state.list[repositoryId].pendingBranchListCommandIds[
        action.meta.requestId
      ] = true;

      // Any list started after the archive succeeded reads the post-archive
      // set; the first one claims the hidden entry and releases it on settle.
      const archiving = state.archivingBranches?.[repositoryId];
      if (archiving) {
        for (const entry of Object.values(archiving)) {
          if (entry.status === "archived" && !entry.refreshRequestId) {
            entry.refreshRequestId = action.meta.requestId;
          }
        }
      }
    });
    builder.addMatcher(
      isAnyOf(loreBranchList.fulfilled.match, loreBranchList.rejected.match),
      (state, action) => {
        const { repositoryId } = action.meta.arg;

        settleArchivingEntries(
          state,
          repositoryId,
          action.meta.requestId,
          loreBranchList.fulfilled.match(action)
        );

        const branchesList = state.list[repositoryId];
        if (!branchesList) return;

        delete branchesList.pendingBranchListCommandIds?.[
          action.meta.requestId
        ];

        // A settlement retires its own stream (requestId is its commandId) —
        // the only retirement path for an AbortError, which never emits END.
        const active = branchesList.activeBranchListCommandIds;
        if (active) {
          for (const loc of ["local", "remote"] as const) {
            if (active[loc] === action.meta.requestId) delete active[loc];
          }
        }

        // Gate invariant: settled only when nothing is streaming into the
        // list; a joiner or cache hit ran no stream of its own.
        if (active?.local || active?.remote) return;

        branchesList.isListingBranches = false;
        // A cancelled stream's list is partial; opening the gate on it is the
        // same bad baseline. The next trigger refetches.
        if (
          loreBranchList.rejected.match(action) &&
          action.error?.name === "AbortError"
        ) {
          return;
        }
        // A genuine failure still releases waiters rather than leaving
        // consumers gated on "not loaded yet" forever.
        branchesList.hasCompletedBranchList = true;
      }
    );
    builder.addMatcher(
      loreLoadRepository.pending.match,
      (state, action: ReturnType<typeof loreLoadRepository.pending>) => {
        // Any load dispatched after the merge settled may release the gate —
        // including one superseding the authoritative refresh. In-flight
        // loads stay out (they read a pre/mid-merge tree); activate:false
        // imports refresh another repository's entry.
        if (
          state.isMergingBranch &&
          state.mergeReleaseCandidates &&
          action.meta.arg.activate !== false
        ) {
          state.mergeReleaseCandidates[action.meta.requestId] = true;
        }
      }
    );
    builder.addMatcher(
      loreLoadRepository.fulfilled.match,
      (state, action: ReturnType<typeof loreLoadRepository.fulfilled>) => {
        const branchId = action.payload.statusRevision.branch;
        const { pendingSwitch } = state;
        // Only a read of the pinned repository interacts with the pin: another
        // repository's load must neither be judged against it nor spend it.
        // Truthiness, not !== null — state preloaded by tests predates the field
        // and arrives undefined.
        if (pendingSwitch && pendingSwitch.repositoryId === action.payload.id) {
          const racedTheSwitch = pendingSwitch.branchId !== branchId;
          // Burned whether or not the read agreed: one-shot, so a second
          // disagreeing read wins rather than sticking the selector.
          state.pendingSwitch = null;
          if (!racedTheSwitch) {
            state.selectedBranchId = branchId;
          }
        } else {
          state.selectedBranchId = branchId;
        }
        // Only a candidate (post-settle read) may release the gate: a
        // pre-merge or mid-merge load fulfilling now would unblock watcher
        // reads that race the transitional tree.
        if (
          state.isMergingBranch &&
          state.mergeReleaseCandidates?.[action.meta.requestId]
        ) {
          state.isMergingBranch = false;
          state.expectedConflictsCount = null;
          state.mergeReleaseCandidates = null;
        }
        // Don't clear mergingFromBranchName yet - we need it during conflict resolution
      }
    );
    builder.addMatcher(
      loreLoadRepository.rejected.match,
      (state, action: ReturnType<typeof loreLoadRepository.rejected>) => {
        const candidates = state.mergeReleaseCandidates;
        if (!state.isMergingBranch || !candidates?.[action.meta.requestId]) {
          return;
        }
        delete candidates[action.meta.requestId];
        // Superseded: the superseding load is a candidate itself; the release
        // decision passes to it.
        if (action.payload === "superseded") return;
        // Genuine failure with no other candidate in flight must still
        // release — everything suppresses on isMergingBranch, so a stuck flag
        // leaves status stale indefinitely. Watchers then re-read.
        if (Object.keys(candidates).length === 0) {
          state.isMergingBranch = false;
          state.expectedConflictsCount = null;
          state.mergeReleaseCandidates = null;
        }
      }
    );
    builder.addMatcher(loreBranchSwitch.pending.match, (state, action) => {
      const { repositoryId, branch } = action.meta.arg;
      state.isSwitchingBranch = true;
      // Only the first switch of a chain records the pre-switch selection —
      // taking it again mid-chain would record the previous switch's optimistic
      // pick and revert to a branch that was never checked out.
      if (!state.switchRequestId) {
        state._previousSelectedBranchId = state.selectedBranchId;
      }
      state.switchRequestId = action.meta.requestId;
      // Only a resolved target may be pinned. Pinning the still-selected
      // pre-switch id would make every correct post-switch read disagree.
      state.pendingSwitch = null;

      const repository = state.list[repositoryId];
      if (!repository) return;

      const localBranchToSwitchTo = Object.values(repository.local ?? {}).find(
        (b) => b.name === branch
      );
      const remoteBranchToSwitchTo = localBranchToSwitchTo
        ? undefined
        : Object.values(repository.remote ?? {}).find((b) => b.name === branch);

      if (remoteBranchToSwitchTo) {
        repository.local[remoteBranchToSwitchTo.id] = {
          ...remoteBranchToSwitchTo,
          location: LoreBranchLocation.LOCAL,
        };
      }

      const target = localBranchToSwitchTo ?? remoteBranchToSwitchTo;
      if (!target) return;

      state.selectedBranchId = target.id;
      state.pendingSwitch = { repositoryId, branchId: target.id };
    });
    builder.addMatcher(loreBranchSwitch.fulfilled.match, (state, action) => {
      if (state.switchRequestId !== action.meta.requestId) return;
      state.isSwitchingBranch = false;
      state.switchRequestId = null;
    });
    builder.addMatcher(loreBranchSwitch.rejected.match, (state, action) => {
      // A newer switch already owns the selection; reverting here would undo it.
      if (state.switchRequestId !== action.meta.requestId) return;
      state.isSwitchingBranch = false;
      state.switchRequestId = null;
      state.selectedBranchId = state._previousSelectedBranchId;
      state.pendingSwitch = null;
    });
    builder.addMatcher(loreBranchCreate.fulfilled.match, (state) => {
      // Creating off a base branch switches to the base first, arming the pin;
      // the create then checks out the new branch, so the next read reports a
      // branch the pin can't know about. Retire it rather than drop that read.
      state.pendingSwitch = null;
    });
    builder.addMatcher(loreBranchMerge.pending.match, (state, action) => {
      // Store the source branch name for conflict resolution display
      state.mergingFromBranchName = action.meta.arg.branch ?? null;
    });
    builder.addMatcher(loreBranchMerge.fulfilled.match, (state) => {
      // The tree is final from here on: start collecting the status loads
      // allowed to release the gate. The authoritative refresh (dispatched on
      // this action, post-reducer) is always among them.
      if (state.isMergingBranch) {
        state.mergeReleaseCandidates = {};
      }
    });
    builder.addMatcher(loreBranchMerge.rejected.match, (state) => {
      state.isMergingBranch = false;
      state.expectedConflictsCount = null;
      state.mergingFromBranchName = null;
      state.mergeReleaseCandidates = null;
    });
    builder.addMatcher(loreBranchPush.pending.match, (state) => {
      state.isPushingBranch = true;
    });
    builder.addMatcher(loreBranchPush.fulfilled.match, (state, action) => {
      state.isPushingBranch = false;
      const { repositoryId, branch: branchName } = action.meta.arg;
      const repo = state.list[repositoryId];
      if (!repo) return;

      const localBranch = branchName
        ? Object.values(repo.local).find((b) => b.name === branchName)
        : repo.local[state.selectedBranchId ?? ""];

      if (localBranch) {
        repo.remote[localBranch.id] = {
          ...localBranch,
          location: LoreBranchLocation.REMOTE,
        };
      }
    });
    builder.addMatcher(loreBranchPush.rejected.match, (state) => {
      state.isPushingBranch = false;
    });
    builder.addMatcher(loreBranchArchive.pending.match, (state, action) => {
      const { repositoryId, branch } = action.meta.arg;
      state.archivingBranches ??= {};
      const archiving = (state.archivingBranches[repositoryId] ??=
        Object.create(null) as Record<string, ArchivingBranch>);
      archiving[branch] = {
        requestId: action.meta.requestId,
        status: "pending",
      };
    });
    builder.addMatcher(loreBranchArchive.fulfilled.match, (state, action) => {
      const { repositoryId, branch } = action.meta.arg;
      const entry = state.archivingBranches?.[repositoryId]?.[branch];
      if (entry?.requestId !== action.meta.requestId) return;
      entry.status = "archived";
    });
    builder.addMatcher(loreBranchArchive.rejected.match, (state, action) => {
      const { repositoryId, branch } = action.meta.arg;
      const archiving = state.archivingBranches?.[repositoryId];
      if (archiving?.[branch]?.requestId !== action.meta.requestId) return;
      delete archiving[branch];
    });
    builder.addMatcher(loreBranchMergeAbort.fulfilled.match, (state) => {
      state.mergingFromBranchName = null;
    });
    builder.addMatcher(loreRevisionCommit.fulfilled.match, (state) => {
      // Clear merge source after conflicts are committed
      state.mergingFromBranchName = null;
    });
  },
});

export const {
  setCreateBranchError,
  loreBranchListBegin,
  loreBranchListEntries,
  loreBranchListEnd,
  setSwitchingBranch,
  setMergingBranch,
  setMergingFromBranchName,
} = branchesSlice.actions;
export default branchesSlice.reducer;
