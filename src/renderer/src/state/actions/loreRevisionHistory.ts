// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke, isAbortError } from "@renderer/utils/awaitLoreInvoke";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import {
  registerCancellableRead,
  type ReadSurface,
} from "@renderer/utils/loreReadCancellation";
import { getErrorMessage, isNotFoundError } from "@shared/loreErrors";
import { ulid } from "ulid";

import { createRowRequestCountReporter, progressRowIdFor } from "./progressRow";

import type { RootState } from "../store";
import type { LoreRevisionHistoryArgs } from "@lore-vcs/sdk/types/args";
import type { InvokeArguments } from "@shared/invoke";

export interface RevisionHistoryMetadata {
  repositoryId: string;
  // The branch the user is viewing, used purely as the storage key in
  // revisionsSlice so a freshly created branch shows its inherited revisions
  // (which the SDK tags with their original branch via the `branch` metadata
  // field). Not what was queried — in the fromRevision path nothing is queried
  // by branch at all.
  branchKey?: string;
  timestamp: number;
  title: string;
  message: string | null;
  branch: string;
  "merged-by": string;
  "created-by": string;
  "committed-by": string;
  "reviewed-by": string;
  "change-request": string;
  "status-checks": string;
  "reverted-from"?: string;
  "cherry-picked-from"?: string;
}

export const DEFAULT_REVISIONS_LIST = 25;

interface RevisionsHistoryRequest {
  globalArgs?: InvokeArguments["loreGlobalArgs"];
  path: string;
  repositoryId: string;
  // Branch OR initial revision, mutually exclusive
  branch?: string;
  fromRevision?: string;
  // Storage-key branch override: key results here even when querying by
  // fromRevision, so fetching another branch doesn't land in the selected one.
  branchKey?: string;
  length?: number;
  force?: boolean;
  showProgress?: boolean;
  // See ProgressRowRequest. Unlike showProgress, leaves the revisions page's
  // loading bar alone (revisionsSlice keys isLoadingMore on showProgress).
  showDeferredProgress?: boolean;
  // See loreLoadRepository's `background`.
  background?: boolean;
  // Set by the page that started this read, so leaving that page cancels it.
  // Omitted for background refreshes and plugin-driven reads — see ReadSurface.
  surface?: ReadSurface;
  // Unix millis lower bound: the SDK stops the walk at revisions created
  // before this. The branch-visualizer pairs it with a revision anchor to
  // scroll back one time window at a time.
  date?: number;
  // Stop the walk at the branch point instead of pulling in the full shared
  // ancestry. Lets the graph fetch each branch's own revisions (the spine is
  // fetched fully via the selected branch) so large repos don't load—and
  // OOM rendering—the same deep history once per branch.
  onlyBranch?: boolean;
}

export const loreRevisionHistory = createAsyncThunk<
  { stoppedAtCache: boolean },
  RevisionsHistoryRequest,
  { state: RootState }
>("lore/revisionHistory", async (request, thunkAPI) => {
  const {
    globalArgs = {},
    path,
    repositoryId,
    branch = undefined,
    fromRevision = undefined,
    branchKey: branchKeyArg = undefined,
    length = DEFAULT_REVISIONS_LIST,
    force = false,
    surface = undefined,
    date = undefined,
    onlyBranch = false,
  } = request;

  // Storage key in revisionsSlice: the branch the user is viewing. SDK's
  // METADATA(branch) reports the original branch of each revision, which
  // differs from the queried branch for inherited revisions (e.g. a new
  // branch created from a parent). For load-more (fromRevision-only) we
  // derive it from the currently selected branch in state.
  // An explicit branchKeyArg overrides that fallback.
  const state = thunkAPI.getState();
  const branchKey =
    branchKeyArg ??
    branch ??
    state.revisions.selectedRevisionsBranchId ??
    state.branches.selectedBranchId ??
    undefined;

  // Key keeps distinct reads separate: local/remote, revision/branch,
  // branchKey, date (progressive-load cutoffs), and onlyBranch.
  const key = `revisionHistory:${repositoryId}:${globalArgs.local ? "local" : "remote"}:${fromRevision ?? branch}:${branchKey ?? ""}:${date ?? ""}:${onlyBranch ? "ob" : ""}`;

  // Delta-stop snapshot, fromRevision walks only: a branch:-anchored fetch
  // drives the stale→prune cycle in refreshRevisionsMiddleware and
  // repositoryMetaMiddleware, so stopping one short would prune live
  // revisions out of the store.
  const knownHashes =
    fromRevision && branchKey
      ? state.revisions.list[repositoryId]?.[branchKey]
      : undefined;
  const hasKnownHashes = Boolean(
    knownHashes && Object.keys(knownHashes).length > 0
  );

  // A concurrent local + remote pair reads the same page and shares one toast
  // row, which shows the higher of the two counts rather than their sum.
  const loadedCounter = createRowRequestCountReporter(
    thunkAPI.dispatch,
    progressRowIdFor(request, thunkAPI.requestId),
    "revisions"
  );

  // Count entries streamed: partial result vs total failure.
  let streamedEntries = 0;
  let loadedEntries = 0;
  let lastHash: string | undefined;
  let stoppedAtCache = false;
  let completed = false;

  // Registered so a branch or repository switch can cancel this read — on
  // 10k-revision branches the stream keeps feeding a store bucket the user
  // already left. Both fetches of a concurrent local/remote pair register
  // individually, so one trigger cancels both. Entries already streamed are
  // valid revisions for their branchKey and stay; refetch on return upserts
  // the rest (refreshRevisionsMiddleware skips its prune on cancelled
  // fetches, so a partial fetch can never mass-delete).
  //
  // A local controller rather than thunkAPI.signal directly: the registry
  // must be able to abort from outside this dispatch, which RTK's signal
  // does not allow. RTK aborts funnel into the same controller so both
  // cancellation paths share one signal.
  const controller = new AbortController();
  const onRtkAbort = () => controller.abort();
  thunkAPI.signal.addEventListener("abort", onRtkAbort);
  if (thunkAPI.signal.aborted) controller.abort();
  const unregister = registerCancellableRead("revisionHistory", {
    abort: () => controller.abort(),
    repositoryPath: path,
    surface,
  });
  // Surface deactivated before this read started; the caller resolves from
  // whatever the slice already holds.
  if (!unregister) {
    thunkAPI.signal.removeEventListener("abort", onRtkAbort);
    return { stoppedAtCache: false };
  }

  try {
    await enqueueLoreCall(
      key,
      () =>
        awaitLoreInvoke<LoreRevisionHistoryArgs>({
          // Resolve on the COMPLETE event, not the invoke reply: the caller
          // reads the revisions slice on resolve, and the reply can outrace
          // the streamed entries' ingestion (returning a partial history).
          resolveOnComplete: true,
          signal: controller.signal,
          args: {
            commandId: ulid(),
            loreLibCall: "revisionHistory",
            loreGlobalArgs: globalArgs,
            loreLibArgs: {
              ...(branch ? { branch } : {}),
              ...(fromRevision ? { revision: fromRevision } : {}),
              ...(date !== undefined ? { date } : {}),
              ...(onlyBranch ? { onlyBranch: true } : {}),
              length,
            },
            repositoryPath: path,
            metadata: { repositoryId, branchKey },
          },
          onEvent: (event) => {
            if (event.tag === LoreEventTag.REVISION_HISTORY_ENTRY) {
              streamedEntries++;
              const hash = event.data.revision;
              lastHash = hash;
              // The anchor of a paged read is already loaded, so it would
              // overcount the toast by one.
              if (hash !== fromRevision) {
                loadedEntries++;
                loadedCounter?.update(loadedEntries);
              }
              // Skip the anchor: lore emits it as the first entry, and a
              // paged read is anchored at a hash that is by definition
              // already stored — stopping on it would fetch nothing.
              if (knownHashes && hash !== fromRevision && knownHashes[hash]) {
                stoppedAtCache = true;
                controller.abort();
              }
            }
          },
        }).catch((err) =>
          // A delta-stop is an early finish, not a cancellation: rejecting
          // would surface as a failure to the loreQueue and to every joiner
          // on this key. A genuine external abort still propagates.
          stoppedAtCache && isAbortError(err)
            ? { status: 0 }
            : Promise.reject(err)
        ),
      { minIntervalMs: 30_000, force }
    );
    completed = true;
  } catch (err) {
    // Keep a partial list on "Not found" (unreachable ancestor) only when
    // entries streamed. No entries, or any other error — including an
    // AbortError from cancellation — rethrows.
    if (streamedEntries === 0 || !isNotFoundError(getErrorMessage(err))) {
      throw err;
    }
  } finally {
    unregister();
    thunkAPI.signal.removeEventListener("abort", onRtkAbort);
    loadedCounter?.flush();
  }

  // A full page with no cache hit means more than `length` revisions landed
  // since the cached region was written, so the gap between the newest fetched
  // revision and that region is still open — walk one more page. Terminates at
  // a cache hit or at end of history. Skipped when the caller owns the paging:
  // `date` (the visualizer's progressive load) or a paginating surface (the
  // revisions page's scroll-back, whose anchor walks away from the cache and
  // would never reach a stopping hash).
  if (
    completed &&
    !stoppedAtCache &&
    hasKnownHashes &&
    streamedEntries >= length &&
    lastHash &&
    date === undefined &&
    surface !== "revisionsPage"
  ) {
    await thunkAPI
      .dispatch(
        loreRevisionHistory({ ...request, branchKey, fromRevision: lastHash })
      )
      .unwrap();
  }

  return { stoppedAtCache };
});
