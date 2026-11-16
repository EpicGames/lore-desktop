// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Reads a named view file's content before any local clone exists, so it
// can be forwarded as `viewRules` the same way a tree-driven selection is
// (see serializeViewFilterSelections). A named view is a snapshot copied at
// apply time, not a live reference to the repository's file.

import { LoreErrorCode, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { splitViewFileContent } from "@shared/viewFileRules";
import { ulid } from "ulid";

import { withRemoteTreeSession } from "./loreRemoteTreeSession";

import type { RemoteTreeConfig } from "./loreRemoteTreeSession";
import type {
  LoreRevisionTreeNodeInfoArgs,
  LoreStorageGetArgs,
} from "@lore-vcs/sdk/types/args";
import type {
  LoreRevisionTreeNodeInfoEventData,
  LoreStorageGetDataEventData,
  LoreStorageGetItemCompleteEventData,
} from "@lore-vcs/sdk/types/events";

export interface RemoteReadViewFileRequest extends RemoteTreeConfig {
  nodeId: number;
}

// storageGet may stream content as more than one fragment (each carrying its
// own offset); growing a plain array and sorting by offset avoids assuming
// delivery order, at the file sizes a view file is capped to (1MB, see
// writeViewFile).
function assembleBytes(
  parts: ReadonlyArray<{ offset: number; bytes: Uint8Array }>
): Uint8Array {
  const sorted = [...parts].sort((a, b) => a.offset - b.offset);
  const total = sorted.reduce((sum, part) => sum + part.bytes.length, 0);
  const out = new Uint8Array(total);
  for (const part of sorted) out.set(part.bytes, part.offset);
  return out;
}

// Returns the file's lines as rules ready for `viewRules`.
export const loreRemoteReadViewFile = createAsyncThunk<
  string[],
  RemoteReadViewFileRequest
>("lore/remoteReadViewFile", async ({ nodeId, ...config }) =>
  withRemoteTreeSession(config, async ({ storeHandleId, treeHandleId }) => {
    let address: LoreRevisionTreeNodeInfoEventData["address"] | undefined;
    await awaitLoreInvoke<LoreRevisionTreeNodeInfoArgs>({
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "revisionTreeNodeInfo",
        repositoryPath: "",
        loreLibArgs: { handle: { handleId: treeHandleId }, nodeId },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REVISION_TREE_NODE_INFO) {
          address = (event.data as LoreRevisionTreeNodeInfoEventData).address;
        }
      },
      errorFallback: "Failed to read the view file's metadata",
    });
    if (!address) {
      throw new Error("revisionTreeNodeInfo did not report a content address");
    }

    const parts: Array<{ offset: number; bytes: Uint8Array }> = [];
    let itemError: { errorCode: number; message: string } | undefined;
    await awaitLoreInvoke<LoreStorageGetArgs>({
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "storageGet",
        repositoryPath: "",
        loreLibArgs: {
          handle: { handleId: storeHandleId },
          items: [
            {
              id: 0,
              partition: config.repository,
              address,
              offset: 0,
              length: 0,
              // false: one reassembled GET_DATA rather than per-fragment
              // streaming. Zero-initialized dataOut selects event-based
              // GET_DATA delivery instead of a synchronous write-through.
              streaming: false,
              localCache: false,
              dataOut: { ptr: new Uint8Array(0), len: 0 },
            },
          ],
        },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.STORAGE_GET_DATA) {
          const data = event.data as LoreStorageGetDataEventData;
          parts.push({ offset: data.offset, bytes: data.bytes });
        } else if (event.tag === LoreEventTag.STORAGE_GET_ITEM_COMPLETE) {
          const data = event.data as LoreStorageGetItemCompleteEventData;
          if (data.error.errorCode !== LoreErrorCode.NONE) {
            itemError = data.error;
          }
        }
      },
      errorFallback: "Failed to read the view file's content",
    });
    if (itemError) {
      throw new Error(
        itemError.message ||
          `Failed to read the view file (error ${itemError.errorCode})`
      );
    }

    const content = new TextDecoder("utf-8").decode(assembleBytes(parts));
    return splitViewFileContent(content);
  })
);
