// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { loreNodeTypeToFsNodeTypeMap } from "@shared/fs";
import { ulid } from "ulid";

import { withRemoteTreeSession } from "./loreRemoteTreeSession";

import type { RemoteTreeConfig } from "./loreRemoteTreeSession";
import type { RemoteTreeEntry } from "./loreRevisionTreeListChildren";
import type { LoreRevisionTreeListChildrenArgs } from "@lore-vcs/sdk/types/args";
import type { LoreNodeType } from "@lore-vcs/sdk/types/enums";
import type { LoreRevisionTreeChildEventData } from "@lore-vcs/sdk/types/events";
import type { FsNodeType } from "@shared/fs";

export interface RemoteRevisionTreeListChildrenRequest extends RemoteTreeConfig {
  // Node whose children are listed; omit (or 0) for the tree root.
  parentNodeId?: number;
}

const toFsNodeType = (kind: number): FsNodeType =>
  loreNodeTypeToFsNodeTypeMap[kind as LoreNodeType] ?? "other";

// Remote counterpart of loreRevisionTreeListChildren, for browsing a
// repository's folders before any local clone exists.
export const loreRemoteRevisionTreeListChildren = createAsyncThunk<
  RemoteTreeEntry[],
  RemoteRevisionTreeListChildrenRequest
>(
  "lore/remoteRevisionTreeListChildren",
  async ({ parentNodeId = 0, ...config }) =>
    withRemoteTreeSession(config, async ({ treeHandleId }) => {
      const children: RemoteTreeEntry[] = [];
      await awaitLoreInvoke<LoreRevisionTreeListChildrenArgs>({
        resolveOnComplete: true,
        args: {
          commandId: ulid(),
          loreLibCall: "revisionTreeListChildren",
          repositoryPath: "",
          loreLibArgs: {
            handle: { handleId: treeHandleId },
            parentNodeId,
          },
        },
        onEvent: (event) => {
          if (event.tag === LoreEventTag.REVISION_TREE_CHILD) {
            const data = event.data as LoreRevisionTreeChildEventData;
            children.push({
              name: String(data.name),
              nodeId: data.nodeId,
              type: toFsNodeType(data.kind),
              size: data.size,
            });
          }
        },
        errorFallback: "Failed to list the remote revision tree's children",
      });
      return children;
    })
);
