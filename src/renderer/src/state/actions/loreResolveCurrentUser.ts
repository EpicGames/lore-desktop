// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { enqueueLoreCall } from "@renderer/utils/loreQueue";
import { ulid } from "ulid";

import type { LoreAuthUserInfoArgs } from "@lore-vcs/sdk/types/args";
import type { LoreAuthUserInfoEvent } from "@lore-vcs/sdk/types/events";

// authUserInfo with no userIds resolves the signed-in identity - id and display
// name - from locally cached tokens instead of the remote directory, so it is
// the one user lookup a server with no auth endpoint can still answer. Tagging
// the call with repositoryId lets loreMiddleware cache the name through the
// normal AUTH_USER_INFO path, so the signed-in user's own revisions resolve
// like any other author's. The result is also stored on the repo entry: null
// means the lookup completed with no identity and clears it; a failed lookup
// rejects and leaves the stored user alone.
export const loreResolveCurrentUser = createAsyncThunk<
  { id: string; name: string } | null,
  { path: string; repositoryId: string }
>("lore/resolveCurrentUser", async ({ path, repositoryId }) =>
  enqueueLoreCall(
    `currentUserInfo:${repositoryId}`,
    async (context) => {
      let user: { id: string; name: string } | null = null;
      await awaitLoreInvoke<LoreAuthUserInfoArgs>({
        enqueuedAt: context?.enqueuedAt,
        queueRun: context?.run,
        args: {
          commandId: ulid(),
          loreLibCall: "authUserInfo",
          repositoryPath: path,
          loreLibArgs: {},
          metadata: { repositoryId },
        },
        // The reply can overtake the streamed AUTH_USER_INFO; COMPLETE cannot.
        resolveOnComplete: true,
        onEvent: (event) => {
          if (event.tag !== LoreEventTag.AUTH_USER_INFO) return;
          const { id, name } = (event as LoreAuthUserInfoEvent).data;
          if (id) user = { id, name: name || id };
        },
      });
      return user;
    },
    { minIntervalMs: 60_000, scope: path }
  )
);
