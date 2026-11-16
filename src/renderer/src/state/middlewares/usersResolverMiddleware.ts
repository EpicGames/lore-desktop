// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { matchRevisionsPath } from "@renderer/utils/urlHelpers";
import { requestUsers } from "@renderer/utils/userInfoBatcher";

import { loreBranchList } from "../actions/loreBranchList";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreResolveCurrentUser } from "../actions/loreResolveCurrentUser";
import { loreRevisionHistory } from "../actions/loreRevisionHistory";
import { lastLoadedRepositoryCombinedBranchesSelector } from "../selectors/lastLoadedRepositoryCombinedBranches";
import { lastLoadedRepositoryRevisionsSelector } from "../selectors/lastLoadedRepositoryRevisionsSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { revisionsHistoryBranchPointUserSelector } from "../selectors/revisionsHistoryBranchPointUserSelector";
import { revisionsHistorySelectedBranchIdSelector } from "../selectors/revisionsHistorySelectedBranchIdSelector";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../store";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

export const usersResolverMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) => (next) => {
    const emitResolveUsersAction = (
      repository: SliceRepository,
      userIds: Set<string>
    ) => {
      // Resolving user ids requires the remote auth server; offline mode still
      // hits it, so a local-only repo has no source to resolve from - skip.
      if (repository.isLocalOnly) return;

      // The batcher drops cached/in-flight ids and coalesces the rest into one
      // call once the revision loads settle. It never rejects.
      void requestUsers(
        { dispatch: storeApi.dispatch, getState: storeApi.getState },
        {
          id: repository.id || "",
          repositoryPath: repository.repositoryPath || "",
        },
        userIds
      );
    };

    return (unknownAction) => {
      const result = next(unknownAction);

      if (loreLoadRepository.fulfilled.match(unknownAction)) {
        const repository = lastLoadedRepositorySelector(storeApi.getState());
        // An authless server resolves no author names at all, but the signed-in
        // user's own identity still comes back from the local token cache -
        // seed it so their revisions show a name, not the unknown placeholder.
        if (repository?.isAuthless && !repository.isLocalOnly) {
          storeApi
            .dispatch(
              loreResolveCurrentUser({
                path: repository.repositoryPath || "",
                repositoryId: repository.id || "",
              })
            )
            .unwrap()
            .catch(() => {});
        }
      }

      if (loreRevisionHistory.fulfilled.match(unknownAction)) {
        const state = storeApi.getState();

        // An in-flight thunk can fulfill after the user left the revisions
        // page; don't resolve users for a page that's gone.
        const surface = unknownAction.meta.arg.surface;
        if (
          surface === "revisionsPage" &&
          !matchRevisionsPath(state.router.location?.pathname ?? "")
        ) {
          return result;
        }

        // Only the selected branch's revisions are read below, so a fetch for
        // another branch (the Branch Explorer fetches one per branch) adds no
        // ids. An undefined key means a load-more on the selected branch.
        const fetchedBranchKey =
          unknownAction.meta.arg.branchKey ?? unknownAction.meta.arg.branch;
        if (
          fetchedBranchKey !== undefined &&
          fetchedBranchKey !== revisionsHistorySelectedBranchIdSelector(state)
        ) {
          return result;
        }

        const repository = lastLoadedRepositorySelector(state);
        if (!repository) {
          return result;
        }

        const revisions = lastLoadedRepositoryRevisionsSelector(state);
        const userIds = new Set<string>();
        for (const rev of revisions) {
          if (rev.metadata["committed-by"]) {
            userIds.add(rev.metadata["committed-by"]);
          }
          if (rev.metadata["reviewed-by"]) {
            userIds.add(rev.metadata["reviewed-by"]);
          }
          if (rev.metadata["created-by"]) {
            userIds.add(rev.metadata["created-by"]);
          }
          if (rev.metadata["merged-by"]) {
            userIds.add(rev.metadata["merged-by"]);
          }
        }

        // Also resolve the branch creator for the "branched from" row: branch-list
        // resolution skips personal branches and may not have run on this page.
        const branchPointUser = revisionsHistoryBranchPointUserSelector(state);
        if (branchPointUser.userId) {
          userIds.add(branchPointUser.userId);
        }

        emitResolveUsersAction(repository, userIds);
      }

      if (loreBranchList.fulfilled.match(unknownAction)) {
        const state = storeApi.getState();

        const repository = lastLoadedRepositorySelector(state);
        if (!repository) {
          return result;
        }

        const branches = lastLoadedRepositoryCombinedBranchesSelector(state);
        const userIds = new Set(
          branches.map((branch) => branch.creator).filter((c) => !!c)
        );

        emitResolveUsersAction(repository, userIds);
      }

      return result;
    };
  };
