// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lists named view files for the clone dialog's Repository view dropdown.
// `LoreViews/` is a prototype convention, not a Lore rule, and still needs
// confirmation with the view-filter owner — kept as a single constant so
// that confirmation is a one-line change.

import { LoreEventTag, LoreErrorCode } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { loreNodeTypeToFsNodeTypeMap } from "@shared/fs";
import { ulid } from "ulid";

import { withRemoteTreeSession } from "./loreRemoteTreeSession";

import type { RemoteTreeConfig } from "./loreRemoteTreeSession";
import type {
  LoreRevisionTreeListChildrenArgs,
  LoreRevisionTreeResolvePathArgs,
} from "@lore-vcs/sdk/types/args";
import type { LoreNodeType } from "@lore-vcs/sdk/types/enums";
import type {
  LoreRevisionTreeChildEventData,
  LoreRevisionTreeResolvePathCompleteEventData,
} from "@lore-vcs/sdk/types/events";

const LORE_VIEWS_FOLDER = "LoreViews";
const VIEW_FILE_EXTENSION = ".view";

export interface RemoteNamedView {
  fileName: string;
  nodeId: number;
}

// LoreViews/ is absent on most repos. Resolving a missing path throws, but
// the errorCode arrives on the resolve-path-complete event, not a separate
// ERROR/LOG event, so the thrown message text can't be relied on — only a
// positively-identified INVALID_ARGUMENTS there resolves to [], anything
// else rethrows.
export const loreRemoteListNamedViews = createAsyncThunk<
  RemoteNamedView[],
  RemoteTreeConfig
>("lore/remoteListNamedViews", async (config) =>
  withRemoteTreeSession(config, async ({ treeHandleId }) => {
    let loreViewsNodeId: number | undefined;
    let resolveErrorCode: number = LoreErrorCode.NONE;
    try {
      await awaitLoreInvoke<LoreRevisionTreeResolvePathArgs>({
        resolveOnComplete: true,
        args: {
          commandId: ulid(),
          loreLibCall: "revisionTreeResolvePath",
          repositoryPath: "",
          loreLibArgs: {
            handle: { handleId: treeHandleId },
            path: LORE_VIEWS_FOLDER,
          },
        },
        onEvent: (event) => {
          if (event.tag === LoreEventTag.REVISION_TREE_RESOLVE_PATH_COMPLETE) {
            const data =
              event.data as LoreRevisionTreeResolvePathCompleteEventData;
            resolveErrorCode = data.errorCode;
            if (data.errorCode === LoreErrorCode.NONE) {
              loreViewsNodeId = data.nodeId;
            }
          }
        },
      });
    } catch (err) {
      if (resolveErrorCode === LoreErrorCode.INVALID_ARGUMENTS) return [];
      throw err;
    }
    if (loreViewsNodeId === undefined) return [];

    const namedViews: RemoteNamedView[] = [];
    await awaitLoreInvoke<LoreRevisionTreeListChildrenArgs>({
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "revisionTreeListChildren",
        repositoryPath: "",
        loreLibArgs: {
          handle: { handleId: treeHandleId },
          parentNodeId: loreViewsNodeId,
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REVISION_TREE_CHILD) {
          const data = event.data as LoreRevisionTreeChildEventData;
          const fileName = String(data.name);
          const isFile =
            loreNodeTypeToFsNodeTypeMap[data.kind as LoreNodeType] === "file";
          if (isFile && fileName.endsWith(VIEW_FILE_EXTENSION)) {
            namedViews.push({ fileName, nodeId: data.nodeId });
          }
        }
      },
      errorFallback: "Failed to list named view files",
    });
    return namedViews;
  })
);
