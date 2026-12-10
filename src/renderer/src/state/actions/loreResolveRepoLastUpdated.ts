// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { setRepoLastUpdated } from "@renderer/state/slices/repositoriesSlice";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import log from "electron-log/renderer";
import { ulid } from "ulid";

import type { RootState } from "../store";
import type { LoreRevisionInfoArgs } from "@lore-vcs/sdk/types/args";

interface ResolveRepoLastUpdatedRequest {
  entryKey: string;
  repositoryPath: string;
  revision: string;
}

// revisionInfo emits the timestamp as a keyed METADATA event ("timestamp" →
// numeric ms epoch), so one call per repo resolves Last Updated.
export const loreResolveRepoLastUpdated = createAsyncThunk<
  void,
  ResolveRepoLastUpdatedRequest,
  { state: RootState }
>(
  "lore/resolveRepoLastUpdated",
  async ({ entryKey, repositoryPath, revision }, thunkAPI) => {
    if (!revision) {
      thunkAPI.dispatch(
        setRepoLastUpdated({ entryKey, timestamp: null, revision: "" })
      );
      return;
    }

    // Queued so hydrate's per-repo dispatch burst dedups and stays under
    // loreQueue's concurrency cap.
    const lookup = enqueueLoreCall<number | null>(
      `repoLastUpdated:${entryKey}:${revision}`,
      async (context) => {
        let value: number | null = null;

        try {
          await awaitLoreInvoke<LoreRevisionInfoArgs>({
            enqueuedAt: context?.enqueuedAt,
            queueRun: context?.run,
            args: {
              commandId: ulid(),
              loreLibCall: "revisionInfo",
              repositoryPath,
              // Head revision is already local; without offline the SDK keeps
              // the stream open on remote/QUIC work minutes after it lands.
              loreGlobalArgs: { local: true, remote: false, offline: true },
              loreLibArgs: { revision },
            },
            // The invoke reply can outrun the stream; COMPLETE cannot, so it
            // guarantees the timestamp METADATA has already reached onEvent.
            resolveOnComplete: true,
            onEvent: (event) => {
              if (event.tag === LoreEventTag.METADATA) {
                const { data } = event as {
                  tag: LoreEventTag.METADATA;
                  data: { key: string; value: { data: unknown } };
                };
                if (data.key === "timestamp") {
                  value = data.value.data as number;
                }
              }
            },
          });
        } catch (error) {
          // Revision not locally resolvable — the cell falls back to "—".
          // Logged so a concurrency or permission failure isn't invisible.
          log.warn(
            `revisionInfo failed for ${repositoryPath} at ${revision}:`,
            error
          );
        }

        return value;
      },
      { scope: repositoryPath }
    );

    let timestamp: number | null = null;

    try {
      timestamp = await lookup;
    } catch (error) {
      // The inner fn swallows its own errors, but the queue still rejects a
      // queued dupe when its run fails; settle on "—", not a stuck skeleton.
      log.warn(`Last Updated lookup was dropped for ${repositoryPath}:`, error);
    }

    thunkAPI.dispatch(setRepoLastUpdated({ entryKey, timestamp, revision }));
  }
);
