// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { loreNodeTypeToFsNodeTypeMap } from "@shared/fs";
import { ulid } from "ulid";

import type {
  LoreRepositoryStatusArgs,
  LoreRevisionTreeCloseArgs,
  LoreRevisionTreeListChildrenArgs,
  LoreRevisionTreeLoadArgs,
  LoreStorageCloseArgs,
  LoreStorageOpenArgs,
} from "@lore-vcs/sdk/types/args";
import type { LoreNodeType } from "@lore-vcs/sdk/types/enums";
import type {
  LoreRepositoryStatusRevisionEventData,
  LoreRevisionTreeChildEventData,
  LoreRevisionTreeLoadedEventData,
  LoreStorageOpenedEventData,
} from "@lore-vcs/sdk/types/events";
import type { FsNodeType } from "@shared/fs";

// Resolve once per browsing session, not per directory expand — each resolve is its own repositoryStatus round trip.
export interface RepositoryRevisionPin {
  repository: string;
  revision: string;
}

export async function resolveRepositoryRevision(
  repositoryPath: string,
  // Cancels the repositoryStatus read in-flight — it's a worker-routed,
  // cancellable read, not just something the caller can walk away from.
  signal?: AbortSignal
): Promise<RepositoryRevisionPin> {
  let pin: RepositoryRevisionPin | undefined;

  await awaitLoreInvoke<LoreRepositoryStatusArgs>({
    // The invoke reply can win the race against the streamed revision event.
    resolveOnComplete: true,
    args: {
      commandId: ulid(),
      loreLibCall: "repositoryStatus",
      repositoryPath,
      loreLibArgs: {},
    },
    onEvent: (event) => {
      if (event.tag === LoreEventTag.REPOSITORY_STATUS_REVISION) {
        const data = event.data as LoreRepositoryStatusRevisionEventData;
        pin = {
          repository: String(data.repository),
          revision: String(data.revision),
        };
      }
    },
    errorFallback: "Failed to read repository status",
    signal,
  });

  if (!pin) {
    throw new Error("repositoryStatus did not report a revision");
  }
  return pin;
}

// No relativePath/fullPath — a remote tree has no filesystem path; a consumer builds paths from the parent chain it walked.
export interface RemoteTreeEntry {
  name: string;
  nodeId: number;
  type: FsNodeType;
  size: number;
}

export interface RevisionTreeListChildrenRequest extends RepositoryRevisionPin {
  repositoryPath: string;
  // Node whose children are listed; omit (or 0) for the tree root.
  parentNodeId?: number;
  operation?: string;
}

const toFsNodeType = (kind: number): FsNodeType =>
  loreNodeTypeToFsNodeTypeMap[kind as LoreNodeType] ?? "other";

// Opens + closes a store/tree handle per call rather than holding one open, trading cross-call session risk for extra round trips.
// Every call below sets resolveOnComplete: true — the invoke reply can win the race against streamed handle/entry events.
export const loreRevisionTreeListChildren = createAsyncThunk<
  RemoteTreeEntry[],
  RevisionTreeListChildrenRequest
>(
  "lore/revisionTreeListChildren",
  async ({
    repositoryPath,
    repository,
    revision,
    parentNodeId = 0,
    operation: operationRef,
  }) => {
    const operation = fromOperationRef(operationRef);
    let storeHandleId: number | undefined;
    let treeHandleId: number | undefined;

    try {
      await awaitLoreInvoke<LoreStorageOpenArgs>({
        operation,
        resolveOnComplete: true,
        args: {
          commandId: ulid(),
          loreLibCall: "storageOpen",
          repositoryPath,
          // storageOpen reads its own repositoryPath arg, not the envelope's.
          loreLibArgs: { repositoryPath },
        },
        onEvent: (event) => {
          if (event.tag === LoreEventTag.STORAGE_OPENED) {
            storeHandleId = (event.data as LoreStorageOpenedEventData).handleId;
          }
        },
        errorFallback: "Failed to open the repository's store",
      });
      if (storeHandleId === undefined) {
        throw new Error("storageOpen did not report a handle");
      }

      await awaitLoreInvoke<LoreRevisionTreeLoadArgs>({
        operation,
        resolveOnComplete: true,
        args: {
          commandId: ulid(),
          loreLibCall: "revisionTreeLoad",
          repositoryPath,
          loreLibArgs: {
            store: { handleId: storeHandleId },
            repository,
            revisionHash: revision,
          },
        },
        onEvent: (event) => {
          if (event.tag === LoreEventTag.REVISION_TREE_LOADED) {
            treeHandleId = (event.data as LoreRevisionTreeLoadedEventData)
              .handleId;
          }
        },
        errorFallback: "Failed to load the repository's revision tree",
      });
      if (treeHandleId === undefined) {
        throw new Error("revisionTreeLoad did not report a handle");
      }

      const children: RemoteTreeEntry[] = [];
      await awaitLoreInvoke<LoreRevisionTreeListChildrenArgs>({
        operation,
        resolveOnComplete: true,
        args: {
          commandId: ulid(),
          loreLibCall: "revisionTreeListChildren",
          repositoryPath,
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
        errorFallback: "Failed to list the revision tree's children",
      });

      return children;
    } finally {
      // Best-effort: a close failure must not shadow a real error above — a leaked handle is reaped by the SDK's own cleanup.
      if (treeHandleId !== undefined) {
        await awaitLoreInvoke<LoreRevisionTreeCloseArgs>({
          operation,
          args: {
            commandId: ulid(),
            loreLibCall: "revisionTreeClose",
            repositoryPath,
            loreLibArgs: { handle: { handleId: treeHandleId } },
          },
        }).catch(() => {});
      }
      if (storeHandleId !== undefined) {
        await awaitLoreInvoke<LoreStorageCloseArgs>({
          operation,
          args: {
            commandId: ulid(),
            loreLibCall: "storageClose",
            repositoryPath,
            loreLibArgs: { handle: { handleId: storeHandleId } },
          },
        }).catch(() => {});
      }
    }
  }
);
