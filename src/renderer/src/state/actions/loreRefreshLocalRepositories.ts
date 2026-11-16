// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import { removeStaleRepositories } from "../slices/repositoriesSlice";

import type { RootState } from "../store";

export const loreRefreshLocalRepositories = createAsyncThunk<
  void,
  void,
  { state: RootState }
>("lore/refreshLocalRepositories", async (_, thunkAPI) => {
  const repos = Object.values(thunkAPI.getState().repositories.list).filter(
    (r): r is NonNullable<typeof r> => r !== undefined
  );
  const results = await Promise.all(
    repos.map((r) => window.api.checkRepositoryExists(r.repositoryPath))
  );
  const staleHashes = repos
    .filter((_, i) => !results[i])
    .map((r) => hashRepositoryPath(r.repositoryPath));
  if (staleHashes.length > 0) {
    thunkAPI.dispatch(removeStaleRepositories(staleHashes));
  }
});
