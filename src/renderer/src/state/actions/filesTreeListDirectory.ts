// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk, SHOULD_AUTOBATCH } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";

import type { FsNode } from "@shared/fs";

export const filesTreeListDirectory = createAsyncThunk<
  FsNode[],
  {
    hashId: string;
    path: string;
    level?: number;
    operation?: string;
  },
  { fulfilledMeta: { [SHOULD_AUTOBATCH]: true } }
>(
  "filesTree/listDirectory",
  async (
    { hashId: _hashId, path, level = 0, operation: operationRef },
    { fulfillWithValue }
  ) => {
    const operation = fromOperationRef(operationRef);
    const files = await (operation
      ? operation.ipc("getRepositoryFs", () =>
          window.api.getRepositoryFs(level, path)
        )
      : window.api.getRepositoryFs(level, path));
    return fulfillWithValue(files, { [SHOULD_AUTOBATCH]: true });
  }
);
