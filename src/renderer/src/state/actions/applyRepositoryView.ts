// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The switch dialog's Apply: revisionSync at the current local revision, not
// the branch tip — an empty revision could pull newer revisions or hit the
// diverged-branch refusal, untested by S4 (ref 25255 owns that recovery).
//
// Records the applied view in repositoryViewSlice only on success — the
// SDK can't report it back (ref 25250), and a refused sync leaves Lore's
// own state (and so the last-known view) unchanged. Keyed by hashed
// repository path, not repositoryId, which the backend shares across every
// local clone.
//
// Also rescans the folders the view change touches on success — outOfViewPaths
// (view pill, bar, cloud badges) is only correctly recomputed by a scan:true
// read — via reconcileAppliedRepositoryView, in its own file (see its header
// for why). That scan races the fs watcher if nothing holds the watcher back
// for the scan's whole duration: isSyncing alone isn't enough, since it
// clears the moment revisionSync resolves, before the scan even starts, and
// the sync's own file deletions would otherwise reach the watcher first.
// repositoriesSlice tracks each repository's own reconciliation lifecycle
// (reconcilingCount) for exactly this, and repositoryFsMiddleware folds the
// active repository's count into areOpsInFlight — per repository, not global,
// since reconciliation is invisible background work (unlike a sync's visible,
// blocking progress) and can run for a while on a large repo; a global flag
// would hold back an unrelated repository's watcher for that whole time if
// the user switched away mid-reconciliation.
//
// refreshRepositoryStatusMiddleware's usual post-sync checkDirty refresh is
// skipped for this revisionSync (it has viewRules set), for the same
// race — reconcileAppliedRepositoryView runs an equivalent refresh itself,
// once its own rescans settle, with activate: false so it can't reactivate a
// repository the user has since switched away from (loreLoadRepository's
// window.api.loadRepository call and lastLoadedRepositoryHash update both
// gate on activate, so this only updates this repository's own slice entry,
// never the active one). activate: false also exempts this call from
// loreLoadRepository's single-cursor supersession check, which would
// otherwise treat this slow, unrelated-repository background read as if it
// were a competing activating load and could reject a real one (tracked
// separately: that exemption now applies to every activate:false caller, not
// just this one, which has its own known trade-off and ticket).
//
// Brackets the sync with a persisted pendingViewApply marker (ref 25924):
// set before the sync, cleared in `finally` so even a terminal failure
// clears it — only a mid-sync quit should leave it on disk. Resuming is
// always safe: Lore publishes the view last, so a re-run recomputes the
// same change.

import { createAsyncThunk } from "@reduxjs/toolkit";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import i18n from "@renderer/utils/i18n";
import { ulid } from "ulid";

import { loreRevisionSync } from "./loreRevisionSync";
import {
  claimNextApplyGeneration,
  reconcileAppliedRepositoryView,
} from "./reconcileAppliedRepositoryView";
import {
  lastLoadedRepositoryOutOfViewPathsSelector,
  lastLoadedRepositoryRevisionLocalSelector,
} from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner } from "../slices/alertBannersSlice";
import {
  clearPendingViewApply,
  setPendingViewApply,
} from "../slices/pendingViewApplySlice";
import {
  setRepositoryView,
  type RepositoryView,
} from "../slices/repositoryViewSlice";

import type { RootState } from "../store";

export interface ApplyRepositoryViewRequest {
  repositoryPath: string;
  repositoryId: string;
  view: RepositoryView;
  // Default fire-and-forget, matching the switch dialog below. Set by
  // addRepositoryViewPath so its button doesn't re-enable, and
  // outOfViewPaths doesn't read stale, before the refresh scan lands.
  awaitRefreshScan?: boolean;
}

// Matches the other success toasts (branchMergeAlertMiddleware.ts,
// repositoryImportAlertMiddleware.ts).
const VIEW_APPLIED_DISMISS_MS = 5000;

// A stuck previous apply (lore-queue saturation, a hung invoke) must not
// block every later apply for this repository forever with no way out and
// no visible feedback — see the warning logged below when this fires.
export const REPO_APPLY_SETTLE_TIMEOUT_MS = 60_000;

// One settlement promise per repository (keyed by hashRepositoryPath, like
// setRepositoryView below — a raw repositoryPath string can arrive in both
// verbatim and realpath'd forms, which would otherwise key the same repo
// twice and skip the serialization). A second apply for the same repo always
// waits for an earlier one's sync AND reconciliation to fully finish before
// computing its own affectedFolders/previousOutOfViewPaths, even when the
// earlier apply is fire-and-forget and its own caller never awaits it.
// Without this, a slower first apply's scan can still own scanCommandId when
// a second apply that needed no scan of its own (e.g. switching to a wider
// view with nothing new to exclude) finishes first; that first scan's late,
// now-stale result then overwrites outOfViewPaths after the more recent
// apply already landed. Object.create(null), per AGENTS.md, since the key
// derives from a user-controlled filesystem path. Entries are deleted once
// settled (if nothing newer replaced them) so a reconciliation a test leaves
// unsettled can't leak into a later test for the same path; see
// __resetApplyRepositoryViewSettlementForTests for a harder reset.
const repoApplySettled: Record<string, Promise<void>> = Object.create(null);

// Test-only — a test that leaves a reconciliation unsettled for some
// repository would otherwise block every later test using that same
// repository path, since the settle-on-completion cleanup never runs for it.
export function __resetApplyRepositoryViewSettlementForTests(): void {
  for (const key of Object.keys(repoApplySettled)) {
    delete repoApplySettled[key];
  }
}

export const applyRepositoryView = createAsyncThunk<
  void,
  ApplyRepositoryViewRequest,
  { state: RootState }
>(
  "lore/applyRepositoryView",
  async (
    { repositoryPath, repositoryId, view, awaitRefreshScan },
    { dispatch, getState }
  ) => {
    // Registered synchronously, before any await, so a second apply for this
    // repo starting microseconds later always sees this one already in the
    // map and waits for it — not a copy taken after some initial work here.
    const key = hashRepositoryPath(repositoryPath);
    // Claimed here too, synchronously and before the timeout-bounded wait
    // below — not after it. If that wait times out instead of actually
    // waiting, this apply's reconciliation still needs a generation number
    // higher than whatever it was waiting on, so the stale one it bypassed
    // can recognise itself as superseded (see claimNextApplyGeneration).
    const myGeneration = claimNextApplyGeneration(repositoryPath);
    const previousSettled = repoApplySettled[key];
    let settle!: () => void;
    const mySettled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    repoApplySettled[key] = mySettled;
    const settleAndCleanup = () => {
      settle();
      // Only clear if nothing newer has already replaced this entry.
      if (repoApplySettled[key] === mySettled) {
        delete repoApplySettled[key];
      }
    };

    try {
      // Only ordering matters here, not the outcome — a failed previous
      // apply's own caller already surfaces its error. Timed out rather than
      // awaited outright: a reconciliation that never settles must not wait
      // on every later apply for this repository forever.
      if (previousSettled) {
        const timedOut = await Promise.race([
          previousSettled.then(() => false),
          new Promise<boolean>((resolve) =>
            setTimeout(() => resolve(true), REPO_APPLY_SETTLE_TIMEOUT_MS)
          ),
        ]);
        if (timedOut) {
          console.warn(
            `Previous view apply for "${repositoryPath}" did not settle ` +
              `within ${REPO_APPLY_SETTLE_TIMEOUT_MS}ms; proceeding anyway.`
          );
        }
      }

      const revision = lastLoadedRepositoryRevisionLocalSelector(getState());
      if (!revision) {
        throw new Error(
          "Cannot switch the repository view: no local revision is loaded"
        );
      }

      // Captured before the sync: the folders this change might affect are
      // whatever was excluded before, union whatever the new rules exclude.
      const previousOutOfViewPaths =
        lastLoadedRepositoryOutOfViewPathsSelector(getState());

      dispatch(setPendingViewApply({ repositoryPath, repositoryId, view }));
      // Spans the sync only: reconciliation below is background work.
      const operation = openOperation("sync", "user");
      try {
        // loreRevisionSync already resolves offline for a local-only
        // repository itself (repositoryIsLocalOnlySelector) — no need to
        // duplicate that here.
        await dispatch(
          loreRevisionSync({
            repositoryPath,
            repositoryId,
            revision,
            viewRules: view.rules,
            showProgress: true,
            operation: toOperationRef(operation),
          })
        ).unwrap();
        operation.settle("ok");
      } catch (error) {
        operation.settle(isCancellation(error) ? "cancelled" : "error");
        throw error;
      } finally {
        dispatch(clearPendingViewApply());
      }

      dispatch(
        setRepositoryView({
          repositoryHash: key,
          view,
        })
      );
      dispatch(
        addAlertBanner({
          id: ulid(),
          status: "success",
          message: i18n.t("repositoryView.toast.applied"),
          autoDismissMs: VIEW_APPLIED_DISMISS_MS,
        })
      );

      // Fire-and-forget by default (the switch dialog doesn't wait on this).
      // addRepositoryViewPath awaits it instead: without that, its caller
      // re-enables the Add-to-view button before outOfViewPaths clears the
      // added path, and a second click re-runs a full sync for an already
      // up-to-date rule set.
      const reconcile = dispatch(
        reconcileAppliedRepositoryView({
          repositoryPath,
          repositoryId,
          view,
          previousOutOfViewPaths,
          generation: myGeneration,
        })
      );
      // Settles the per-repo gate once reconciliation itself finishes, not
      // when this function returns — a fire-and-forget caller must still
      // block a second apply on this until the scans/refresh actually land.
      reconcile.then(settleAndCleanup, settleAndCleanup);

      if (awaitRefreshScan) {
        await reconcile;
      } else {
        void reconcile;
      }
    } catch (error) {
      settleAndCleanup();
      throw error;
    }
  }
);
