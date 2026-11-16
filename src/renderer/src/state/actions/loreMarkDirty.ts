// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreFileDirtyArgs } from "@lore-vcs/sdk/types/args";

export const loreMarkDirty = createAsyncThunk<
  void,
  { repositoryPath: string; paths: string[] }
>("lore/markDirty", async ({ repositoryPath, paths }) => {
  if (!paths.length) return;

  // Reject on failure. The caller pairs this with a status read that uses
  // checkDirty (not a full scan), so it only reconciles files already marked
  // dirty here. If marking fails silently, those paths would be skipped by
  // checkDirty and the change would vanish from status — surface the error
  // instead of swallowing it.
  await awaitLoreInvoke<LoreFileDirtyArgs>({
    args: {
      commandId: ulid(),
      loreLibCall: "fileDirty",
      repositoryPath,
      loreLibArgs: {
        paths,
      },
    },
    errorFallback: "Error marking files dirty",
  });
});
