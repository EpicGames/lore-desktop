// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreFileDirtyArgs } from "@lore-vcs/sdk/types/args";

// Bounds one IPC message and the path checks main runs before each call.
export const MARK_DIRTY_CHUNK_SIZE = 1_000;

export interface LoreMarkDirtyFailure {
  message: string;
  // The failed chunk and every chunk after it, in order.
  unmarkedPaths: string[];
}

export const loreMarkDirty = createAsyncThunk<
  void,
  { repositoryPath: string; paths: string[] },
  { rejectValue: LoreMarkDirtyFailure }
>("lore/markDirty", async ({ repositoryPath, paths }, { rejectWithValue }) => {
  if (!paths.length) return undefined;

  // Reject on failure. The caller pairs this with a status read that uses
  // checkDirty (not a full scan), so it only reconciles files already marked
  // dirty here. If marking fails silently, those paths would be skipped by
  // checkDirty and the change would vanish from status — surface the error
  // instead of swallowing it.
  for (let i = 0; i < paths.length; i += MARK_DIRTY_CHUNK_SIZE) {
    try {
      await awaitLoreInvoke<LoreFileDirtyArgs>({
        args: {
          commandId: ulid(),
          loreLibCall: "fileDirty",
          repositoryPath,
          loreLibArgs: {
            paths: paths.slice(i, i + MARK_DIRTY_CHUNK_SIZE),
          },
        },
        errorFallback: "Error marking files dirty",
      });
    } catch (error) {
      // Main refuses a repository that is no longer the loaded one, so a
      // switch mid-run fails here; the caller marks the rest once it is back.
      return rejectWithValue({
        message: error instanceof Error ? error.message : String(error),
        unmarkedPaths: paths.slice(i),
      });
    }
  }
  return undefined;
});
