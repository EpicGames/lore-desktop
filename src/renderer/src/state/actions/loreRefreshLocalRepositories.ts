// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import { setRepositoriesMissing } from "../slices/repositoriesSlice";

import type { RootState } from "../store";

// Flags clones whose folder is gone (a rename looks identical to a delete, so
// dropping the entry would silently lose it) and unflags ones that reappeared.
export const loreRefreshLocalRepositories = createAsyncThunk<
  void,
  void,
  { state: RootState }
>("lore/refreshLocalRepositories", async (_, thunkAPI) => {
  const repos = Object.values(thunkAPI.getState().repositories.list).filter(
    (r): r is NonNullable<typeof r> => r !== undefined && !!r.repositoryPath
  );
  const results = await Promise.all(
    repos.map((r) => window.api.checkRepositoryExists(r.repositoryPath))
  );
  // Only entries whose flag actually flips, so routine mount/focus refreshes
  // don't dispatch (and re-persist) when nothing changed.
  const missingKeys = repos
    .filter((r, i) => !results[i] && !r.isMissing)
    .map((r) => hashRepositoryPath(r.repositoryPath));
  const foundKeys = repos
    .filter((r, i) => results[i] && r.isMissing)
    .map((r) => hashRepositoryPath(r.repositoryPath));
  if (missingKeys.length > 0 || foundKeys.length > 0) {
    thunkAPI.dispatch(setRepositoriesMissing({ missingKeys, foundKeys }));
  }
});
