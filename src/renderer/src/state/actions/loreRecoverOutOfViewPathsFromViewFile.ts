// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Recovery for ref 25827: a status read is a no-op against an
// already-materialized working copy, so it reports nothing excluded even
// with a genuinely active view. .lore/view is Lore Core's own durable
// cache, so this reads it directly and seeds outOfViewPaths instead of
// waiting on an event that may never fire.
//
// computeOutOfViewPaths returns [] for an unparseable view file (a
// reserved pattern character, e.g. `/Engine/*`) the same as a genuinely
// empty one — "no view", not a guess. The dialogs block that syntax on
// input, but the CLI's `--view`/`sync --view` bypasses them, leaving
// outOfViewPaths silently wrong with no signal why.

import { createAsyncThunk } from "@reduxjs/toolkit";
import { computeOutOfViewPaths } from "@renderer/utils/computeOutOfViewPaths";
import { decodeWithBom } from "@renderer/utils/decodeWithBom";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import i18n from "@renderer/utils/i18n";
import { findUnsafeViewFilterLine } from "@renderer/utils/viewFilterPathspec";

import { lastLoadedRepositoryFileTreeSelector } from "../selectors/lastLoadedRepositoryFileTreeSelector";
import { addAlertBanner } from "../slices/alertBannersSlice";
import { setOutOfViewPaths } from "../slices/repositoriesSlice";

import type { RootState } from "../store";

// Stable per-repository id, not a fresh ulid() per dispatch: this thunk has
// no "already handled" memo by design (see FilesTreeOutOfViewBannerConnected),
// so it can legitimately re-run within one load — a fresh id each call
// stacked duplicate banners instead of addAlertBanner collapsing them by id.
const UNSAFE_VIEW_FILE_ALERT_PREFIX = "unsafe-view-file-";

export const loreRecoverOutOfViewPathsFromViewFile = createAsyncThunk<
  void,
  { repositoryPath: string },
  { state: RootState }
>(
  "lore/recoverOutOfViewPathsFromViewFile",
  async ({ repositoryPath }, { dispatch, getState }) => {
    // Repo-relative path, resolved by main against whichever repository its
    // FS IPC is bound to — only safe after an activating load, never for an
    // activate:false background/import load.
    const file = await window.api.loadRepositoryFile(".lore/view");
    if (file.byteLength === 0) return;

    const viewFileContent = decodeWithBom(file.content);

    // Run before computeOutOfViewPaths: that function treats this same case as empty.
    const lines = viewFileContent
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));
    const unsafeLine = findUnsafeViewFilterLine(lines);
    if (unsafeLine !== undefined) {
      dispatch(
        addAlertBanner({
          id: `${UNSAFE_VIEW_FILE_ALERT_PREFIX}${hashRepositoryPath(repositoryPath)}`,
          status: "warning",
          message: i18n.t("repositoryView.toast.unsafeViewFile", {
            line: unsafeLine,
          }),
        })
      );
      return;
    }

    const tree = lastLoadedRepositoryFileTreeSelector(getState());
    if (tree.length === 0) return;

    const outOfViewPaths = computeOutOfViewPaths(viewFileContent, tree);
    if (outOfViewPaths.length === 0) return;

    dispatch(setOutOfViewPaths({ repositoryPath, outOfViewPaths }));
  }
);
