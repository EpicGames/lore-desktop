// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Thin wrapper over loreRevisionTreeListChildren: the cache this feeds
// (filesTreeSlice.trackedChildren) is keyed by display path, not nodeId,
// so the path rides along in meta.arg for the reducer.

import { createAsyncThunk } from "@reduxjs/toolkit";

import { loreRevisionTreeListChildren } from "./loreRevisionTreeListChildren";

import type { RemoteTreeEntry } from "./loreRevisionTreeListChildren";
import type { AppDispatch } from "../store";

export interface FilesTreeListTrackedChildrenRequest {
  hashId: string;
  repositoryPath: string;
  repository: string;
  revision: string;
  // Repo-relative path whose tracked children are being listed; "" for root.
  path: string;
  parentNodeId: number;
  operation?: string;
}

export const filesTreeListTrackedChildren = createAsyncThunk<
  RemoteTreeEntry[],
  FilesTreeListTrackedChildrenRequest,
  { dispatch: AppDispatch }
>(
  "filesTree/listTrackedChildren",
  async (
    { repositoryPath, repository, revision, parentNodeId, operation },
    { dispatch }
  ) =>
    dispatch(
      loreRevisionTreeListChildren({
        repositoryPath,
        repository,
        revision,
        parentNodeId,
        ...(operation ? { operation } : {}),
      })
    ).unwrap()
);
