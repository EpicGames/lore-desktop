// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { stagedFileCount } from "@renderer/utils/operationProgress";
import { toRepositoryRelativePath } from "@renderer/utils/toRepositoryRelativePaths";
import { ulid } from "ulid";

import { createCumulativeCountReporter, progressRowIdFor } from "./progressRow";
import { setOptimisticStagingBulk } from "../slices/submitFlowSlice";

import type { ProgressRowRequest } from "./progressRow";
import type { LoreFileStageArgs } from "@lore-vcs/sdk/types/args";

export interface FileStageMetadata {
  repositoryId: string;
}

type LoreFileStageRequest = LoreFileStageArgs &
  ProgressRowRequest & {
    repositoryPath: string;
    paths: string[];
    // From the caller's operation; whoever opened it settles it.
    operation?: string;
  };

export const loreFileStage = createAsyncThunk<
  void,
  LoreFileStageRequest & FileStageMetadata
>("lore/fileStage", async (request, { dispatch, requestId }) => {
  const { repositoryPath, repositoryId, paths, operation } = request;
  const counter = createCumulativeCountReporter(
    dispatch,
    progressRowIdFor(request, requestId),
    "staged"
  );
  // One bulk dispatch for immediate UI feedback: per-path dispatches would
  // re-render the whole tree once per file on multi-path stages.
  const entries: Record<string, boolean> = Object.create(null);
  for (const fullPath of paths) {
    entries[toRepositoryRelativePath(repositoryPath, fullPath)] = true;
  }
  dispatch(setOptimisticStagingBulk({ repositoryId, entries }));
  await awaitLoreInvoke<LoreFileStageArgs>({
    onEvent: counter
      ? (event) => {
          if (
            event.tag === LoreEventTag.FILE_STAGE_PROGRESS ||
            event.tag === LoreEventTag.FILE_STAGE_END
          ) {
            counter.update(stagedFileCount(event.data.count));
          }
        }
      : undefined,
    operation: fromOperationRef(operation),
    args: {
      commandId: ulid(),
      loreLibCall: "fileStage",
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
