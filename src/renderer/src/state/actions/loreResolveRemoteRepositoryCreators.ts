// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke, isAbortError } from "@renderer/utils/awaitLoreInvoke";
import { buildRemoteRepositoryUrl } from "@renderer/utils/urlHelpers";
import { ulid } from "ulid";

import { setRemoteRepositoryCreators } from "../slices/serversSlice";

import type { RootState } from "../store";
import type {
  LoreAuthUserInfoArgs,
  LoreRepositoryInfoArgs,
} from "@lore-vcs/sdk/types/args";
import type {
  LoreAuthUserInfoEvent,
  LoreRepositoryDataEvent,
} from "@lore-vcs/sdk/types/events";

// One in-flight resolve per server.
const inFlight = new Set<string>();

export const loreResolveRemoteRepositoryCreators = createAsyncThunk<
  void,
  { serverUrl: string },
  { state: RootState }
>(
  "lore/resolveRemoteRepositoryCreators",
  async ({ serverUrl }, { getState, dispatch, signal }) => {
    if (inFlight.has(serverUrl)) return;

    const cached = getState().servers.repositoriesCache[serverUrl] ?? [];
    const pending = cached.filter((r) => r.creatorUsername === undefined);
    if (pending.length === 0) return;

    inFlight.add(serverUrl);
    try {
      // 1. repositoryInfo per repo → creator id (the N+1). Aborting the thunk
      // (leaving the Remote repositories page) cancels every in-flight invoke
      // of the burst via the shared signal; the AbortError rethrows past the
      // per-entry catch so aborted entries stay unresolved (retried on the
      // next visit) instead of being recorded as creator-less.
      const creatorByRepoId: Record<string, string | null> = {};
      await Promise.all(
        pending.map(async (entry) => {
          try {
            const url = buildRemoteRepositoryUrl(
              serverUrl,
              entry.repoPath || entry.name
            );
            let creatorId: string | null = null;
            await awaitLoreInvoke<LoreRepositoryInfoArgs>({
              signal,
              args: {
                commandId: ulid(),
                loreLibCall: "repositoryInfo",
                repositoryPath: "",
                loreLibArgs: { repositoryUrl: url },
              },
              onEvent: (event) => {
                if (event.tag === LoreEventTag.REPOSITORY_DATA) {
                  creatorId =
                    String((event as LoreRepositoryDataEvent).data.creator) ||
                    null;
                }
              },
            });
            creatorByRepoId[entry.id] = creatorId;
          } catch (err) {
            if (isAbortError(err)) throw err;
            creatorByRepoId[entry.id] = null;
          }
        })
      );

      // 2. Resolve all unique creator ids to usernames in one batch.
      const uniqueIds = [
        ...new Set(
          Object.values(creatorByRepoId).filter((v): v is string => !!v)
        ),
      ];
      const nameById: Record<string, string> = {};
      if (uniqueIds.length > 0) {
        await awaitLoreInvoke<LoreAuthUserInfoArgs>({
          signal,
          args: {
            commandId: ulid(),
            loreLibCall: "authUserInfo",
            repositoryPath: "",
            loreLibArgs: { userIds: uniqueIds },
          },
          onEvent: (event) => {
            if (event.tag === LoreEventTag.AUTH_USER_INFO) {
              const data = (event as LoreAuthUserInfoEvent).data;
              nameById[String(data.id)] = String(data.name);
            }
          },
        });
      }

      // 3. Map back per repo. "" = resolved with no match (don't retry).
      const byId: Record<string, string> = {};
      for (const entry of pending) {
        const cid = creatorByRepoId[entry.id];
        byId[entry.id] = cid ? (nameById[cid] ?? "") : "";
      }
      dispatch(setRemoteRepositoryCreators({ serverUrl, byId }));
    } finally {
      inFlight.delete(serverUrl);
    }
  }
);
