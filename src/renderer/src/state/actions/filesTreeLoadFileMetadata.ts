// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { FileMetadata } from "./filesTreeLoadFile";
import type { LoreFileHistoryArgs } from "@lore-vcs/sdk/types/args";
import type {
  LoreFileHistoryEvent,
  LoreMetadataEvent,
} from "@lore-vcs/sdk/types/events";

export const filesTreeLoadFileMetadata = createAsyncThunk<
  FileMetadata,
  {
    hashId: string;
    path: string;
    repositoryPath: string;
    filePath: string;
    // When set, fetch metadata for this specific revision instead of "latest".
    // Required for conflict variants so ~mine (revisionLocal) and ~theirs
    // (revisionMerged) show distinct metadata — otherwise both fall back to
    // "latest local" and display the same revision hash + timestamp.
    revision?: string;
    // Which entry wins when the stream yields more than one FILE_HISTORY /
    // timestamp METADATA. "first" (default) matches the original loop, which
    // broke on the first match. "last" keeps the most recent event's values.
    selection?: "first" | "last";
  }
>(
  "filesTree/loadFileMetadata",
  async (
    { path, repositoryPath, filePath, revision, selection = "first" },
    { signal }
  ) => {
    const isLocal = path.endsWith("~mine") || path.endsWith("~base");

    let timestamp: number | null = null;
    let revisionHash: string | null = null;
    let revisionNumber: number | null = null;
    let foundFileHistory = false;

    // signal: switching conflict files aborts this dispatch from
    // filesTreeMiddleware, cancelling the fileHistory read so quick switching
    // during resolution doesn't stack serial 600ms reads.
    await awaitLoreInvoke<LoreFileHistoryArgs>({
      signal,
      args: {
        commandId: ulid(),
        repositoryPath,
        loreLibCall: "fileHistory",
        loreLibArgs: {
          path: `${repositoryPath}${filePath}`,
          length: 1,
          ...(revision ? { revision } : {}),
        },
        loreGlobalArgs: { local: isLocal, remote: !isLocal },
      },
      onEvent: (event) => {
        // First-wins (the default) skips later events once a value is set,
        // matching the original loop's break. Last-wins lets each event
        // overwrite the previous one.
        if (event.tag === LoreEventTag.FILE_HISTORY) {
          if (selection === "last" || !foundFileHistory) {
            const historyEvent = event as LoreFileHistoryEvent;
            revisionHash = historyEvent.data.revision ?? null;
            revisionNumber = historyEvent.data.revisionNumber ?? null;
          }
          foundFileHistory = true;
        }
        if (foundFileHistory && event.tag === LoreEventTag.METADATA) {
          const metadataEvent = event as LoreMetadataEvent;
          if (
            metadataEvent.data.key === "timestamp" &&
            (selection === "last" || timestamp === null)
          ) {
            timestamp = metadataEvent.data.value.data as number;
          }
        }
      },
    });

    return { timestamp, revisionHash, revisionNumber };
  }
);
