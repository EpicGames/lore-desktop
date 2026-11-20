// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import {
  hasLastLoadedRepositorySelector,
  lastLoadedRepositoryBranchNameSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositoryLocalBranchesSelector,
} from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const synthesizedBranch = (name: string | null | undefined) =>
  name ? ({ name } as LoreBranchListEntryEventData) : null;

// Synthesized entries are keyed on the name alone, so the same object comes
// back across status reads while the name is unchanged.
const statusBranchEntrySelector = createSelector(
  [lastLoadedRepositoryBranchNameSelector],
  synthesizedBranch
);
const defaultBranchEntrySelector = createSelector(
  [lastLoadedRepositoryDefaultBranchNameSelector],
  synthesizedBranch
);

export const lastLoadedRepositorySelectedBranchSelector = createSelector(
  [
    hasLastLoadedRepositorySelector,
    lastLoadedRepositoryLocalBranchesSelector,
    (state: RootState) => state.branches.selectedBranchId,
    (state: RootState) => statusBranchEntrySelector(state),
    (state: RootState) => defaultBranchEntrySelector(state),
  ],
  (hasRepository, local, selectedBranchId, statusBranch, defaultBranch) => {
    if (!hasRepository) {
      return null;
    }
    const localBranches = Object.values(local ?? {});

    // A branch switch sets selectedBranchId to the entry's id.
    const selected = localBranches.find((b) => b.id === selectedBranchId);
    if (selected) return selected;

    // Re-read every load, so it outranks the persisted list's isCurrent, which
    // can flag a branch the CLI has since left. Synthesized when the name has
    // no entry yet (fresh clone, or a branch created outside the app).
    if (statusBranch) {
      return (
        localBranches.find((b) => b.name === statusBranch.name) ?? statusBranch
      );
    }

    // Nothing authoritative to name it with; isCurrent is the last resort.
    return localBranches.find((b) => b.isCurrent) ?? defaultBranch;
  }
);

export const lastLoadedRepositorySelectedBranchNameSelector = createSelector(
  [(state: RootState) => lastLoadedRepositorySelectedBranchSelector(state)],
  (selectedBranch) => selectedBranch?.name
);
