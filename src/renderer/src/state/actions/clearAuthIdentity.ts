// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Drops a cached auth identity so the next interactive login can offer a
// different account. authLoginInteractive has no force-account-picker flag, so
// clearing the rejected token first is the only way out of a NOT_AUTHORIZED loop
// (e.g. signed in with a service account when the repo needs the personal one).

import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import type { LoreAuthLogoutArgs } from "@lore-vcs/sdk/types/args";

interface ClearAuthIdentityOptions {
  repositoryPath: string;
  // Auth server to clear against. Empty resolves from the repository.
  authUrl?: string;
  // Identity to remove. Empty removes every identity for the auth URL, signing
  // out other repos on that server too — so pass it when known.
  userId?: string;
}

export async function clearAuthIdentity({
  repositoryPath,
  authUrl,
  userId,
}: ClearAuthIdentityOptions): Promise<void> {
  try {
    await awaitLoreInvoke<LoreAuthLogoutArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "authLogout",
        repositoryPath,
        loreLibArgs: {
          ...(authUrl ? { authUrl } : {}),
          ...(userId ? { userId } : {}),
        },
      },
    });
  } catch {
    // Best effort: a failed logout must not block the login that follows.
  }
}
