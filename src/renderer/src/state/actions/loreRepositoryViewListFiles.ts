// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lists named view files for the switch dialog's dropdown: files ending
// ".view" in a top-level `LoreViews/` folder at the pinned revision. That
// folder name is an unconfirmed convention, not a Lore rule — a repository
// without one just has no named views, not an error.

import { LoreNodeType } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";

import { withLoreViewsFolder } from "./withLoreViewsFolder";

import type { WithLoreViewsFolderRequest } from "./withLoreViewsFolder";

const VIEW_FILE_SUFFIX = ".view";

export type RepositoryViewListFilesRequest = WithLoreViewsFolderRequest;

export const loreRepositoryViewListFiles = createAsyncThunk<
  string[],
  RepositoryViewListFilesRequest
>("lore/repositoryViewListFiles", async (request) =>
  withLoreViewsFolder(request, async ({ viewsFolder, listChildren }) => {
    if (!viewsFolder) return [];

    const viewsFolderChildren = await listChildren(viewsFolder.nodeId);
    return viewsFolderChildren
      .filter(
        (child) =>
          child.kind === LoreNodeType.FILE &&
          String(child.name).endsWith(VIEW_FILE_SUFFIX)
      )
      .map((child) => String(child.name))
      .sort((a, b) => a.localeCompare(b));
  })
);
