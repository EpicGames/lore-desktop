// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared open/close lifecycle for an in-memory store bound to a remote, used
// to read a repository's tree before any local clone exists. Each call opens
// and closes its own handles — the same per-call trade-off
// loreRevisionTreeListChildren makes for the local case.
//
// repositoryPath is "" throughout: no local repository exists yet, and ""
// is the envelope's no-repository-context sentinel (src/shared/invoke.ts).

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type {
  LoreRevisionTreeCloseArgs,
  LoreRevisionTreeLoadArgs,
  LoreStorageCloseArgs,
  LoreStorageOpenArgs,
} from "@lore-vcs/sdk/types/args";
import type {
  LoreRevisionTreeLoadedEventData,
  LoreStorageOpenedEventData,
} from "@lore-vcs/sdk/types/events";

export interface RemoteTreeConfig {
  remoteUrl: string;
  repository: string;
  revision: string;
}

export interface RemoteTreeSession {
  storeHandleId: number;
  treeHandleId: number;
}

export async function withRemoteTreeSession<T>(
  config: RemoteTreeConfig,
  work: (session: RemoteTreeSession) => Promise<T>
): Promise<T> {
  let storeHandleId: number | undefined;
  let treeHandleId: number | undefined;

  try {
    await awaitLoreInvoke<LoreStorageOpenArgs>({
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "storageOpen",
        repositoryPath: "",
        loreLibArgs: {
          inMemory: true,
          hasRemoteConfig: true,
          remoteConfig: { remoteUrl: config.remoteUrl },
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.STORAGE_OPENED) {
          storeHandleId = (event.data as LoreStorageOpenedEventData).handleId;
        }
      },
      errorFallback: "Failed to open an in-memory store bound to the remote",
    });
    if (storeHandleId === undefined) {
      throw new Error("storageOpen did not report a handle");
    }

    await awaitLoreInvoke<LoreRevisionTreeLoadArgs>({
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "revisionTreeLoad",
        repositoryPath: "",
        loreLibArgs: {
          store: { handleId: storeHandleId },
          repository: config.repository,
          revisionHash: config.revision,
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REVISION_TREE_LOADED) {
          treeHandleId = (event.data as LoreRevisionTreeLoadedEventData)
            .handleId;
        }
      },
      errorFallback: "Failed to load the remote revision tree",
    });
    if (treeHandleId === undefined) {
      throw new Error("revisionTreeLoad did not report a handle");
    }

    return await work({ storeHandleId, treeHandleId });
  } finally {
    // Best-effort: a close failure must not shadow a real error from above.
    if (treeHandleId !== undefined) {
      await awaitLoreInvoke<LoreRevisionTreeCloseArgs>({
        args: {
          commandId: ulid(),
          loreLibCall: "revisionTreeClose",
          repositoryPath: "",
          loreLibArgs: { handle: { handleId: treeHandleId } },
        },
      }).catch(() => {});
    }
    if (storeHandleId !== undefined) {
      await awaitLoreInvoke<LoreStorageCloseArgs>({
        args: {
          commandId: ulid(),
          loreLibCall: "storageClose",
          repositoryPath: "",
          loreLibArgs: { handle: { handleId: storeHandleId } },
        },
      }).catch(() => {});
    }
  }
}
