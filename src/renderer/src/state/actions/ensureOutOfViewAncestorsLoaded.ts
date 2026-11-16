// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Force-loads the ancestor directories of every out-of-view path so the
// hidden-folder count doesn't wait on the user to expand them first (see
// collectOutOfViewAncestorDirectories for why). Best effort: a failed read
// just leaves the count's existing "unknown counts as folder" default in
// place, not worth surfacing an error for a count badge.

import { createAsyncThunk } from "@reduxjs/toolkit";

import { filesTreeListDirectories } from "./filesTreeListDirectories";
import { collectOutOfViewAncestorDirectories } from "../../utils/collectOutOfViewAncestorDirectories";
import { lastLoadedRepositoryRevisionLocalSelector } from "../selectors/lastLoadedRepositorySelector";

import type { RootState } from "../store";

export const ensureOutOfViewAncestorsLoaded = createAsyncThunk<
  void,
  { outOfViewPaths: readonly string[] },
  { state: RootState }
>(
  "filesTree/ensureOutOfViewAncestorsLoaded",
  async ({ outOfViewPaths }, { dispatch, getState }) => {
    const paths = collectOutOfViewAncestorDirectories(outOfViewPaths);
    if (paths.length === 0) return;

    const hashId = lastLoadedRepositoryRevisionLocalSelector(getState()) ?? "";
    // Not unwrap()ped: a total read failure would reject, and this is a
    // best-effort accuracy pass, not something that should surface an error.
    await dispatch(filesTreeListDirectories({ hashId, paths }));
  }
);
