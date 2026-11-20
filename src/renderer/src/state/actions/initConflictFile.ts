// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { decodeWithBom } from "@renderer/utils/decodeWithBom";
import { parseConflictMarkers } from "@renderer/utils/parseConflictMarkers";

import {
  setConflictInitialized,
  setConflictOriginalContent,
} from "../slices/submitFlowSlice";

import type { RootState } from "../store";

export const initConflictFile = createAsyncThunk<
  void,
  { repositoryId: string; filePath: string },
  { state: RootState }
>(
  "submitFlow/initConflictFile",
  async ({ repositoryId, filePath }, { getState, dispatch }) => {
    const state = getState();
    const existing =
      state.submitFlow.conflictOriginalContents[repositoryId]?.[filePath];
    // Empty string = uninitialized; a prior abort/race can leave a poisoning entry.
    if (existing) return;

    // Working copy still has markers (fresh conflict, or a stale backup).
    const repoFile = await window.api.loadRepositoryFile(filePath);
    const repoContent = repoFile.byteLength
      ? decodeWithBom(repoFile.content)
      : "";
    const markers = parseConflictMarkers(repoContent);

    if (markers.length > 0) {
      await window.api.copyRepoFileToTemp(filePath);
      dispatch(
        setConflictOriginalContent({
          repositoryId,
          filePath,
          content: repoContent,
        })
      );
      return;
    }

    // Working copy was overwritten by merge middleware — use the backup.
    const backupFile = await window.api.loadConflictBackup(filePath);
    const content = backupFile.byteLength
      ? decodeWithBom(backupFile.content)
      : "";

    if (content) {
      dispatch(setConflictOriginalContent({ repositoryId, filePath, content }));
      return;
    }

    // Delete/modify conflict (no markers, no backup; variants carry the diff).
    // Back up the working copy's markerless content so deleted-side detection
    // survives a resolution emptying the file (empty when local-deleted).
    if (repoContent) {
      dispatch(
        setConflictOriginalContent({
          repositoryId,
          filePath,
          content: repoContent,
        })
      );
    }
    // Mark initialised so the loading gate stops waiting. Re-running on the next
    // selection re-evaluates, so a stale flag from an abort race is harmless.
    dispatch(setConflictInitialized({ repositoryId, filePath }));
  }
);
