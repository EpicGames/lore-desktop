// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { unstagedFileCount } from "@renderer/utils/operationProgress";
import { toRepositoryRelativePath } from "@renderer/utils/toRepositoryRelativePaths";
import { ulid } from "ulid";

import { createCumulativeCountReporter, progressRowIdFor } from "./progressRow";
import { setOptimisticStagingBulk } from "../slices/submitFlowSlice";

import type { ProgressRowRequest } from "./progressRow";
import type { LoreFileUnstageArgs } from "@lore-vcs/sdk/types/args";

export interface FileUnstageMetadata {
  repositoryId: string;
}

type LoreFileUnstageRequest = LoreFileUnstageArgs &
  ProgressRowRequest & {
    repositoryPath: string;
    paths: string[];
  };

export const loreFileUnstage = createAsyncThunk<
  void,
  LoreFileUnstageRequest & FileUnstageMetadata
>("lore/fileUnstage", async (request, { dispatch, requestId }) => {
  const { repositoryPath, repositoryId, paths } = request;
  const counter = createCumulativeCountReporter(
    dispatch,
    progressRowIdFor(request, requestId),
    "unstaged"
  );
  // One bulk dispatch for immediate UI feedback: per-path dispatches would
  // re-render the whole tree once per file on "Unstage all" / "Revert all".
  const entries: Record<string, boolean> = Object.create(null);
  for (const fullPath of paths) {
    entries[toRepositoryRelativePath(repositoryPath, fullPath)] = false;
  }
  dispatch(setOptimisticStagingBulk({ repositoryId, entries }));
  await awaitLoreInvoke<LoreFileUnstageArgs>({
    onEvent: counter
      ? (event) => {
          if (
            event.tag === LoreEventTag.FILE_UNSTAGE_PROGRESS ||
            event.tag === LoreEventTag.FILE_UNSTAGE_END
          ) {
            counter.update(unstagedFileCount(event.data.count));
          }
        }
      : undefined,
    args: {
      commandId: ulid(),
      loreLibCall: "fileUnstage",
      repositoryPath: repositoryPath,
      loreLibArgs: {
        paths,
      },
      metadata: {},
    },
  });
  // A collapsed row outlives this request; hand it the remainder.
  counter?.flush();
});
