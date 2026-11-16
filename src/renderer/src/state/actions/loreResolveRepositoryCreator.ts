// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type {
  LoreAuthUserInfoArgs,
  LoreRepositoryInfoArgs,
} from "@lore-vcs/sdk/types/args";
import type { LoreRepositoryDataEvent } from "@lore-vcs/sdk/types/events";

export interface RepositoryCreatorInfo {
  // Creator user id (null when repositoryInfo had none).
  creator: string | null;
  // Resolved username, or null if it couldn't be resolved.
  creatorUsername: string | null;
}

export const loreResolveRepositoryCreator = createAsyncThunk<
  RepositoryCreatorInfo,
  { repositoryPath: string; creator?: string }
>("lore/resolveRepositoryCreator", async ({ repositoryPath, creator }) => {
  let creatorId = creator ?? null;

  if (!creatorId) {
    let repositoryDataEvent: LoreRepositoryDataEvent | null = null;
    await awaitLoreInvoke<LoreRepositoryInfoArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "repositoryInfo",
        repositoryPath,
        loreLibArgs: {},
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REPOSITORY_DATA) {
          repositoryDataEvent = event as LoreRepositoryDataEvent;
        }
      },
    });
    creatorId = repositoryDataEvent
      ? String((repositoryDataEvent as LoreRepositoryDataEvent).data.creator) ||
        null
      : null;
  }

  if (!creatorId) return { creator: null, creatorUsername: null };

  let creatorUsername: string | null = null;
  await awaitLoreInvoke<LoreAuthUserInfoArgs>({
    args: {
      commandId: ulid(),
      loreLibCall: "authUserInfo",
      repositoryPath,
      loreLibArgs: { userIds: [creatorId] },
    },
    onEvent: (event) => {
      if (event.tag === LoreEventTag.AUTH_USER_INFO) {
        creatorUsername = String(event.data.name) || null;
      }
    },
  });

  return { creator: creatorId, creatorUsername };
});
