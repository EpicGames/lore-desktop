// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { BRANCH_LIST_SPLIT_ENABLED } from "@renderer/utils/branchListScope";

import { loreBranchList } from "../actions/loreBranchList";
import { branchFilterSelector } from "../selectors/branchFilterSelector";
import { repositoryIsLocalOnlySelector } from "../selectors/repositoryIsLocalOnlySelector";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch } from "../store";

export type BranchListTrigger =
  | "firstLoad"
  | "commit"
  | "merge"
  | "create"
  | "archive"
  | "push"
  | "sync"
  | "manual"
  | "remoteEnabled"
  | "view";

export type RefreshMode = "force" | "throttled" | "none";

export interface BranchListRefreshRule {
  local: RefreshMode;
  remote: RefreshMode;
}

const LOCAL_ONLY_CHANGE: BranchListRefreshRule = {
  local: "force",
  remote: "none",
};

const RULES: Record<BranchListTrigger, BranchListRefreshRule> = {
  firstLoad: { local: "force", remote: "throttled" },
  commit: LOCAL_ONLY_CHANGE,
  merge: LOCAL_ONLY_CHANGE,
  create: LOCAL_ONLY_CHANGE,
  archive: LOCAL_ONLY_CHANGE,
  push: LOCAL_ONLY_CHANGE,
  sync: { local: "force", remote: "force" },
  manual: { local: "force", remote: "force" },
  // With the split off the remote half rides the combined local listing.
  remoteEnabled: {
    local: BRANCH_LIST_SPLIT_ENABLED ? "none" : "force",
    remote: "force",
  },
  view: { local: "throttled", remote: "throttled" },
};

export function branchListRefreshRule(
  trigger: BranchListTrigger
): BranchListRefreshRule {
  return RULES[trigger];
}

// The refresh resolves with each listing's final action; a failure or
// cancellation arrives as a rejected one. The local listing decides: remote
// fails routinely offline, and its own command record still shows the failure.
export function branchListRefreshOutcome(
  finals: unknown
): "ok" | "error" | "cancelled" {
  const all = Array.isArray(finals) ? finals : [];
  const local = all.filter(
    (final) =>
      (final as { meta?: { arg?: { location?: unknown } } } | null)?.meta?.arg
        ?.location === "local"
  );
  const failed = (local.length > 0 ? local : all).find((final) =>
    loreBranchList.rejected.match(final)
  ) as ReturnType<typeof loreBranchList.rejected> | undefined;
  if (!failed) return "ok";
  return isCancellation(failed.error) ? "cancelled" : "error";
}

export function dispatchBranchListRefresh(
  dispatch: AppDispatch,
  repository: Pick<SliceRepository, "id" | "repositoryPath">,
  rule: BranchListRefreshRule,
  opts: {
    background?: boolean;
    showProgress?: boolean;
    userRequested?: boolean;
    // Ref of the operation every listing of this refresh runs for.
    operation?: string;
  } = {}
): Promise<unknown> {
  // A thunk so the Remote-filter check reads current state in this one place.
  const { operation, userRequested, ...localOpts } = opts;
  return dispatch((_dispatch, getState) => {
    const state = getState();
    // Judged by the target repo's path, not the loaded one: a commit can land
    // in a repo that is no longer the loaded one.
    const remoteEnabled =
      branchFilterSelector(state).remote &&
      !repositoryIsLocalOnlySelector(state, repository.repositoryPath);

    // Remote fails routinely offline or signed out: deferred, silent toast here;
    // remoteBranchesAlertMiddleware owns its one failure banner.
    const settled: Promise<unknown>[] = [];
    for (const location of ["local", "remote"] as const) {
      const mode = rule[location];
      if (mode === "none") continue;
      if (location === "remote" && !remoteEnabled) continue;
      settled.push(
        dispatch(
          loreBranchList({
            repositoryId: repository.id,
            path: repository.repositoryPath,
            location,
            force: mode === "force",
            ...(location === "local"
              ? localOpts
              : { showDeferredProgress: true }),
            ...(operation && { operation }),
            ...(userRequested && { userRequested }),
          })
        )
      );
    }
    return Promise.all(settled);
  });
}
