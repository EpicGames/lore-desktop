// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";

export const filesTreeDownloadAsset = createAsyncThunk<
  void,
  {
    path: string;
  }
>("filesTree/downloadAsset", async ({ path }) => {
  await window.api.downloadRepositoryAsset(path);

  return;
});
