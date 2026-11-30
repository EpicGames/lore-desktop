// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18nInstance from "@renderer/utils/i18n";
import { isIgnoreRuleFile } from "@renderer/utils/isIgnoreRuleFile";
import { startAfterRunningScans } from "@renderer/utils/runningScans";
import { toRepositoryRelativePathOrNull } from "@renderer/utils/toRepositoryRelativePaths";
import { safeDecode } from "@renderer/utils/urlHelpers";
import { ConflictResolutionSide } from "@shared/conflicts";

import { filesTreeListDirectories } from "../actions/filesTreeListDirectories";
import { filesTreeLoadFile } from "../actions/filesTreeLoadFile";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreMarkDirty } from "../actions/loreMarkDirty";
import { loreRepositoryScan } from "../actions/loreRepositoryScan";
import { markFileAsResolved } from "../actions/markFileAsResolved";
import { reconcileAppliedRepositoryView } from "../actions/reconcileAppliedRepositoryView";
import { conflictResolutionSelector } from "../selectors/conflictResolutionSelector";
import { fileTreeSelectedPathSelector } from "../selectors/fileTreeSelectedPathSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner } from "../slices/alertBannersSlice";
import { invalidateFiles } from "../slices/filesTreeSlice";

import type { AppDispatch, RootState } from "../store";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

// Parent dir taking into account posix/windows paths
const parentDir = (p: string): string => {
  if (!p) return p;
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (i <= 0) {
    return p;
  }
  return p.slice(0, i);
};

// Leading-slash form, which is the convention the file-tree actions and
// fileTreeSelectedPathSelector use. Watcher paths arrive in the platform's
// native separators while repositoryPath comes from the CLI argument, so the
// two can disagree on slash style — hence the shared normalising helper rather
// than a local prefix chop.
const relativeToRepo = (repoPath: string, fullPath: string): string => {
  const relative = toRepositoryRelativePathOrNull(repoPath, fullPath);
  // The tree is rooted at the repository, so a path outside it is not
  // addressable here; fall back to the root as before.
  return relative === null ? "/" : `/${relative}`;
};

// The active repository's own reconcilingCount matters alongside isSyncing,
// not instead of it: isSyncing covers the revisionSync that does the actual
// disk deletion for a view-filtered repo's dropped folders; reconcilingCount
// covers the rescan that runs after, which isSyncing clearing on sync's own
// resolution would otherwise leave racing the fs watcher for those same
// paths. Scoped to whichever repository is currently active (not global):
// reconciliation is invisible background work that can run for a while on a
// large repo, so a global flag would hold back an unrelated repository's
// watcher for that whole time if the user switched away mid-reconciliation.
const areOpsInFlight = (state: RootState): boolean =>
  state.branches.isSwitchingBranch ||
  state.branches.isMergingBranch ||
  state.revisions.isCommitting ||
  state.revisions.isSyncing ||
  (lastLoadedRepositorySelector(state)?.reconcilingCount ?? 0) > 0;

export const repositoryFsMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) => (next) => {
    // Watcher batches buffered during a multi-step operation for a
    // post-operation flush. They can't just be dropped: batches are never
    // re-delivered, and the terminal checkDirty refresh only re-examines
    // paths already marked dirty.
    let suppressedFsBatch: {
      repositoryPath: string;
      paths: Set<string>;
    } | null = null;

    // False = the paths are not flagged; the caller must skip its checkDirty
    // read, which would silently drop the change from status.
    const markDirtyOrWarn = async (
      repositoryPath: string,
      paths: string[]
    ): Promise<boolean> => {
      try {
        await storeApi
          .dispatch(loreMarkDirty({ repositoryPath, paths }))
          .unwrap();
        return true;
      } catch {
        storeApi.dispatch(
          addAlertBanner({
            // Stable id keyed to the repo so repeated failures don't stack.
            id: `mark-dirty-error:${repositoryPath}`,
            status: "warning",
            message: i18nInstance.t("repository.markDirty.error"),
          })
        );
        return false;
      }
    };

    const flushSuppressedBatch = async (): Promise<void> => {
      const buffered = suppressedFsBatch;
      if (!buffered) return;
      const state = storeApi.getState();
      if (areOpsInFlight(state)) return;
      suppressedFsBatch = null;
      // Repo switched since buffering: reading its repo would re-activate it.
      if (
        lastLoadedRepositorySelector(state)?.repositoryPath !==
        buffered.repositoryPath
      ) {
        return;
      }
      if (
        !(await markDirtyOrWarn(buffered.repositoryPath, [...buffered.paths]))
      ) {
        return;
      }
      // Re-checked after the await: a new operation's terminal refresh now
      // covers the just-marked paths, and a switched repo must not be read.
      const postMarkDirtyState = storeApi.getState();
      const repository = lastLoadedRepositorySelector(postMarkDirtyState);
      if (
        !repository ||
        areOpsInFlight(postMarkDirtyState) ||
        repository.repositoryPath !== buffered.repositoryPath
      ) {
        return;
      }
      storeApi.dispatch(
        loreLoadRepository({
          path: buffered.repositoryPath,
          statusArgs: { staged: true, checkDirty: true },
        })
      );
      // The conflict gate reads post-operation status, so a merge that ended
      // in conflicts correctly blocks the rescan.
      rescanForIgnoreEdits(buffered.paths, repository);
    };

    // A running walk may have passed the edited paths: wait for any running
    // scan, then rescan once. Edits arriving meanwhile coalesce (last wins).
    let ignoreRescanInFlight = false;
    const isLoadedRepository = (repositoryPath: string) =>
      lastLoadedRepositorySelector(storeApi.getState())?.repositoryPath ===
      repositoryPath;
    let ignoreRescanPending: {
      repositoryPath: string;
      repositoryId: string;
    } | null = null;

    const dispatchIgnoreRescan = (args: {
      repositoryPath: string;
      repositoryId: string;
    }) => {
      if (ignoreRescanInFlight) {
        ignoreRescanPending = args;
        return;
      }
      ignoreRescanInFlight = true;
      void startAfterRunningScans(args.repositoryPath, () => {
        if (!isLoadedRepository(args.repositoryPath)) return;
        // Promise.resolve: thunk dispatch returns a promise in production,
        // but keep .finally safe if a mock/plain action slips through.
        return Promise.resolve(
          storeApi.dispatch(
            loreRepositoryScan({ reason: "ignore-change", ...args })
          )
        );
      }).finally(() => {
        ignoreRescanInFlight = false;
        const pending = ignoreRescanPending;
        ignoreRescanPending = null;
        // Replay only if the repo is still the loaded one.
        if (pending && isLoadedRepository(pending.repositoryPath)) {
          dispatchIgnoreRescan(pending);
        }
      });
    };

    // An ignore-file edit can't converge through the incremental read
    // (un-ignored files didn't change on disk, so checkDirty never visits
    // them); only a full scan re-evaluates them. Gate on lastScannedAt:
    // scanning is the only way ignoredPaths gets populated — and goes stale —
    // and a prior scan proves the user accepts the walk cost. Never-scanned
    // repos (large ones by policy) get no surprise first walk. Never scan
    // during a conflict (scan strips flagConflict).
    const rescanForIgnoreEdits = (
      changedPaths: Iterable<string>,
      repository: NonNullable<ReturnType<typeof lastLoadedRepositorySelector>>
    ): void => {
      let hasIgnoreEdit = false;
      for (const p of changedPaths) {
        if (isIgnoreRuleFile(p)) {
          hasIgnoreEdit = true;
          break;
        }
      }
      if (!hasIgnoreEdit) return;
      const hasConflict = repository.statusFiles.some(
        (file) => file.flagConflict
      );
      if (!hasConflict && repository.lastScannedAt !== undefined) {
        dispatchIgnoreRescan({
          repositoryPath: repository.repositoryPath,
          repositoryId: repository.id,
        });
      }
    };

    window.api.onRepositoryFsChange(
      async (_ipcEvent, { added, deleted, modified }) => {
        const state = storeApi.getState();
        const repository = lastLoadedRepositorySelector(state);
        const repositoryPath = repository?.repositoryPath;
        const selectedFilePath = fileTreeSelectedPathSelector(state);
        const hashId = repository?.statusRevision?.revisionLocal;

        if (!repositoryPath || !hashId) return;

        // A current-deleted conflict has no backed-up content, only the
        // initialised flag, so check both.
        const selectedUnslashed = selectedFilePath.startsWith("/")
          ? selectedFilePath.slice(1)
          : selectedFilePath;
        const isConflictInResolution =
          !!state.submitFlow.conflictOriginalContents?.[repository.id]?.[
            selectedUnslashed
          ] ||
          !!state.submitFlow.conflictInitialized?.[repository.id]?.[
            selectedUnslashed
          ];

        const allChanged = [...added, ...modified, ...deleted];

        // Stale the cache first — even mid-operation: this batch is never
        // re-delivered, a same-revision switch keeps this bucket, and a
        // status-read failure below must not leave changed entries trusted.
        // "/" is relativeToRepo's outside-the-repo fallback, not a file key.
        const changedRelative = allChanged
          .map((p) => relativeToRepo(repositoryPath, p))
          .filter((p) => p !== "/");
        if (changedRelative.length > 0) {
          storeApi.dispatch(
            invalidateFiles({ hashId, paths: changedRelative })
          );
        }

        // Buffer, don't act, during multi-step operations: acting would race
        // the SDK's transitional state, and refreshRepositoryStatusMiddleware
        // issues the authoritative read on the terminal action. The buffered
        // paths flush after that read settles.
        if (areOpsInFlight(state)) {
          if (suppressedFsBatch?.repositoryPath !== repositoryPath) {
            suppressedFsBatch = { repositoryPath, paths: new Set() };
          }
          for (const p of allChanged) suppressedFsBatch.paths.add(p);
          return;
        }

        // Don't reload a conflict file we're resolving: it renders from the
        // variants + backup, not the working copy. Reloading the file we just
        // wrote would recompute the selectors and flash the result editor.
        const reloadCurrentFileIfNeeded = (path: string) => {
          if (isConflictInResolution) return;
          const relativePath = relativeToRepo(repositoryPath, path);
          if (selectedFilePath === relativePath) {
            storeApi.dispatch(
              filesTreeLoadFile({
                hashId,
                path: safeDecode(selectedFilePath) ?? "",
                repositoryPath: repository.repositoryPath,
              })
            );
          }
        };

        const affectedDirs = new Set<string>();
        for (const p of [...added, ...deleted]) {
          affectedDirs.add(parentDir(p));
          // Sometimes modified files are detected as added ones
          reloadCurrentFileIfNeeded(p);
        }
        for (const p of [...modified]) {
          affectedDirs.add(p);
          reloadCurrentFileIfNeeded(p);
        }

        // One mutation: dispatching per directory invalidates the expensive
        // file-tree selector once per directory. Runs before markDirty: disk
        // reads don't need it, and it queues behind other lore calls.
        if (affectedDirs.size > 0) {
          storeApi.dispatch(
            filesTreeListDirectories({
              hashId,
              paths: [...affectedDirs].map((dir) =>
                relativeToRepo(repositoryPath, dir)
              ),
            })
          );
        }

        // Mark only changed files dirty so the next status read can skip the
        // full filesystem scan.
        if (!(await markDirtyOrWarn(repositoryPath, allChanged))) {
          return;
        }

        // checkDirty re-examines the files already marked dirty against the
        // filesystem (without a full scan) and clears the flag on any whose
        // content now matches the tracked revision. This handles the case
        // where a change is reverted in the editor: the revert triggers a
        // fresh fs change that re-marks the file dirty, and checkDirty then
        // clears it so the file no longer shows as modified.
        // Deliberately NOT marked `background` — see backgroundFailureMiddleware
        // for why watcher-driven reads stay silent.
        const statusReload = storeApi.dispatch(
          loreLoadRepository({
            path: repositoryPath,
            statusArgs: { staged: true, checkDirty: true },
          })
        );

        // The open conflict file renders from a one-time snapshot
        // (conflictOriginalContents) plus in-app block choices — resolving it
        // externally (e.g. `lore branch merge resolve`) clears
        // flagConflictUnresolved without touching either, so the Result panel
        // keeps showing it as unresolved even after the status refresh above
        // makes the sidebar show it resolved. Re-run the same disk-reread +
        // reconciliation `markFileAsResolved` does when clicked manually.
        if (isConflictInResolution) {
          const repositoryId = repository.id;
          // Promise.resolve, not .then: the mocked dispatch in tests returns a
          // plain object with .unwrap (not a real promise/thenable).
          const reconciled = Promise.resolve(statusReload).then(() => {
            const freshState = storeApi.getState();
            const freshRepository = lastLoadedRepositorySelector(freshState);
            const statusFile = freshRepository?.statusFiles.find(
              (f) => f.path === selectedUnslashed
            );
            const alreadyReconciled =
              conflictResolutionSelector(
                freshState,
                repositoryId,
                selectedUnslashed
              ) !== ConflictResolutionSide.INDETERMINATE;

            if (
              statusFile?.flagConflict &&
              !statusFile.flagConflictUnresolved &&
              !alreadyReconciled
            ) {
              storeApi.dispatch(
                markFileAsResolved({
                  repositoryId,
                  filePath: selectedUnslashed,
                })
              );
            }
          });
          // A throw inside the callback would otherwise surface as an
          // unhandled rejection on the watcher path.
          void reconciled.catch(() => {});
        }

        rescanForIgnoreEdits(allChanged, repository);
      }
    );

    return (action) => {
      const result = next(action);
      if (!suppressedFsBatch) return result;

      // Flush once a repo-wide checkDirty read settles — the shape of the
      // authoritative post-operation refresh. Flushing on the terminal action
      // instead would race that read (supersede it or join it and get status
      // computed before the flush's markDirty landed).
      if (
        loreLoadRepository.fulfilled.match(action) ||
        loreLoadRepository.rejected.match(action)
      ) {
        // Safe: the match guard above proves the action shape; TS just can't
        // carry the thunk's generics through the || union.
        const { statusArgs } = (
          action as ReturnType<typeof loreLoadRepository.fulfilled>
        ).meta.arg;
        if (statusArgs?.checkDirty && !statusArgs.paths?.length) {
          void flushSuppressedBatch();
        }
        return result;
      }

      // Same reasoning for a view-apply's post-sync rescan: areOpsInFlight
      // buffers the watcher through the active repository's reconcilingCount,
      // so this is attempted once it settles — flushSuppressedBatch's own
      // areOpsInFlight check still no-ops it if a different repository is
      // now active and reconciling.
      if (
        reconcileAppliedRepositoryView.fulfilled.match(action) ||
        reconcileAppliedRepositoryView.rejected.match(action)
      ) {
        void flushSuppressedBatch();
      }

      return result;
    };
  };
