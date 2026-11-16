// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk, SHOULD_AUTOBATCH } from "@reduxjs/toolkit";

import type { FsNode } from "@shared/fs";

export const filesTreeListDirectory = createAsyncThunk<
  FsNode[],
  {
    hashId: string;
    path: string;
    level?: number;
  },
  { fulfilledMeta: { [SHOULD_AUTOBATCH]: true } }
>(
  "filesTree/listDirectory",
  async ({ hashId: _hashId, path, level = 0 }, { fulfillWithValue }) => {
    const files = await window.api.getRepositoryFs(level, path);
    return fulfillWithValue(files, { [SHOULD_AUTOBATCH]: true });
  }
);
