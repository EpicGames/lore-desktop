// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { loreBranchList } from "../actions/loreBranchList";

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
  remoteEnabled: { local: "force", remote: "force" },
  view: { local: "throttled", remote: "throttled" },
};

export function branchListRefreshRule(
  trigger: BranchListTrigger
): BranchListRefreshRule {
  return RULES[trigger];
}

export function dispatchBranchListRefresh(
  dispatch: AppDispatch,
  repository: Pick<SliceRepository, "id" | "repositoryPath">,
  rule: BranchListRefreshRule,
  opts: { background?: boolean; showProgress?: boolean } = {}
): Promise<unknown> {
  // Only local gets progress/failure flags (FAILED rows, banners): remote fails
  // routinely offline or signed out, so it only records listStatus.remote.error.
  const settled: Promise<unknown>[] = [];
  for (const location of ["local", "remote"] as const) {
    const mode = rule[location];
    if (mode === "none") continue;
    settled.push(
      dispatch(
        loreBranchList({
          repositoryId: repository.id,
          path: repository.repositoryPath,
          location,
          force: mode === "force",
          ...(location === "local" ? opts : {}),
        })
      )
    );
  }
  return Promise.all(settled);
}
