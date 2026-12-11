// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";

import type { RootState } from "../store";
import type { FsFile } from "@shared/fs";

// The "Load preview (N)" button on a file over the preview-size gate
// (FilesTreeBinaryFile): a full read the user asked for explicitly, so a
// failure here must reach the UI (offline retry) instead of degrading to an
// empty/deleted-file guess. Cancelling (.abort()) only abandons this dispatch:
// RTK races the abort against the payload promise, so no fulfilled action is
// ever dispatched for it — main keeps reading, but Redux never sees the result.
export const filesTreeForceLoadFile = createAsyncThunk<
  FsFile,
  { hashId: string; path: string },
  { state: RootState }
>("filesTree/forceLoadFile", async ({ path }) => {
  return await window.api.loadRepositoryFile(path, { force: true });
});
