// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";

import { addIgnoredPaths } from "../slices/repositoriesSlice";

interface FilesTreeAddToIgnoreRequest {
  repositoryPath: string;
  // Repo-relative, forward-slash path of the item to ignore.
  relativePath: string;
  isDirectory: boolean;
}

export const filesTreeAddToIgnore = createAsyncThunk<
  void,
  FilesTreeAddToIgnoreRequest
>(
  "filesTree/addToIgnore",
  async ({ repositoryPath, relativePath, isDirectory }, { dispatch }) => {
    await window.api.addRepositoryToIgnore(relativePath, isDirectory);
    // Push the plain repo-relative path (what isPathIgnored matches), not the
    // anchored pattern written to the file.
    dispatch(addIgnoredPaths({ repositoryPath, paths: [relativePath] }));
  }
);
