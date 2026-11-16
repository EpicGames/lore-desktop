// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";

import { loreBranchCreate } from "./loreBranchCreate";

import type { RootState } from "../store";

interface BranchRestoreRequest {
  repositoryId: string;
  repositoryPath: string;
  branchId: string;
  showProgress?: boolean;
}

// Wraps loreBranchCreate rather than invoking lore directly so every
// create-keyed matcher (branch-list refresh, write tracking) still fires.
export const loreBranchRestore = createAsyncThunk<
  void,
  BranchRestoreRequest,
  { state: RootState }
>(
  "lore/branchRestore",
  async (
    { repositoryId, repositoryPath, branchId },
    { dispatch, getState }
  ) => {
    // Read the raw tombstones, not the plugin projection: the projection drops
    // personal branches, which can still be revealed and restored in the graph.
    const tombstones = getState().archivedBranches.list[repositoryId];
    const entry =
      tombstones && Object.prototype.hasOwnProperty.call(tombstones, branchId)
        ? tombstones[branchId]
        : undefined;
    if (!entry) {
      throw new Error(`Archived branch ${branchId} not found`);
    }
    await dispatch(
      loreBranchCreate({
        repositoryId,
        repositoryPath,
        branch: entry.name,
        id: branchId,
      })
    ).unwrap();
  }
);
