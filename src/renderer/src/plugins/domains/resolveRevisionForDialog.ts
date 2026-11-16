// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Resolve a revision hash to the display fields needed by the sync-to-revision
// confirmation dialog. Searches the selected branch first, then all loaded
// branches. Returns null when the hash isn't found in any loaded branch.

import { deriveRevisionTitle } from "@renderer/state/selectors/deriveRevisionTitle";
import { lastLoadedRepositoryBaseBranchesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches";
import { selectRevisionsForBranch } from "@renderer/state/selectors/lastLoadedRepositoryRevisionsSelector";

import type { RootState } from "@renderer/state/store";

export function resolveRevisionForDialog(
  state: RootState,
  repositoryId: string,
  revisionHash: string
): { revisionNumber: number; title: string; branchId?: string } | null {
  const findInBranch = (branchId: string) => {
    const entry = selectRevisionsForBranch(state, repositoryId, branchId).find(
      (r) => r.revision === revisionHash
    );
    return entry
      ? {
          revisionNumber: entry.revisionNumber,
          title: deriveRevisionTitle(entry).title,
          branchId,
        }
      : null;
  };

  const selected = state.branches.selectedBranchId;
  if (selected) {
    const hit = findInBranch(selected);
    if (hit) return hit;
  }
  for (const branch of lastLoadedRepositoryBaseBranchesSelector(state)) {
    const hit = findInBranch(branch.id);
    if (hit) return hit;
  }
  return null;
}
