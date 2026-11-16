// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { isGrpcTransportLog } from "@shared/loreLogRelevance";
import { ulid } from "ulid";

import {
  interpretAuthEvents,
  isAuthlessError,
  needsReauth as computeNeedsReauth,
} from "./authResult";
import { clearAuthIdentity } from "./clearAuthIdentity";

import type {
  LoreAuthLocalUserInfoArgs,
  LoreAuthLoginInteractiveArgs,
} from "@lore-vcs/sdk/types/args";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// Shared by any thunk that calls a remote `loreLibCall` directly
// (repositoryClone, the bare-clone bootstrap): checks the cached identity
// against the server and, if it's missing, expired, or rejected, runs the
// interactive login flow before the caller's real invoke.
//
// No signal param: authLocalUserInfo/authLoginInteractive never run in a
// worker (@shared/loreWorker), so nothing here is actually cancellable —
// the caller checks signal.aborted once this resolves instead.

// Concurrent callers (e.g. the clone dialog's repo read, then Clone) share one
// check per server, or each opens its own browser login page.
const inFlightByServer: Record<string, Promise<void>> = Object.create(null);

export function ensureAuthenticated(serverUrl: string): Promise<void> {
  const pending = inFlightByServer[serverUrl];
  if (pending) return pending;
  const check = authenticate(serverUrl).finally(() => {
    delete inFlightByServer[serverUrl];
  });
  inFlightByServer[serverUrl] = check;
  return check;
}

async function authenticate(serverUrl: string): Promise<void> {
  const authEvents: LoreEvent[] = [];
  try {
    await awaitLoreInvoke<LoreAuthLocalUserInfoArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "authLocalUserInfo",
        repositoryPath: "",
        loreLibArgs: { withIdentityToken: true, authEndpoint: serverUrl },
      },
      onEvent: (event) => {
        // Bound the buffer to events interpretAuthEvents consumes: COMPLETE
        // (status), AUTH_USER_TOKEN (token), ERROR (no-auth-endpoint), and the
        // gRPC LOG for the silent authless case.
        if (
          event.tag === LoreEventTag.COMPLETE ||
          event.tag === LoreEventTag.AUTH_USER_TOKEN ||
          event.tag === LoreEventTag.ERROR ||
          isGrpcTransportLog(event)
        ) {
          authEvents.push(event);
        }
      },
    });
  } catch {
    // authLocalUserInfo returns non-zero status for explicit authless
    // servers; events are still collected above, so interpret them rather
    // than forcing reauth on the thrown status.
  }
  const authResult = interpretAuthEvents(authEvents);

  if (!computeNeedsReauth(authResult)) return;

  // The browser flow reuses the rejected token, repeating the denial.
  if (authResult.notAuthorized) {
    await clearAuthIdentity({
      repositoryPath: "",
      authUrl: serverUrl,
      userId: authResult.tokenEvent?.data.id,
    });
  }
  try {
    await awaitLoreInvoke<LoreAuthLoginInteractiveArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "authLoginInteractive",
        repositoryPath: "",
        loreLibArgs: { noBrowser: false, remoteUrl: serverUrl },
      },
    });
  } catch (loginErr) {
    // A server with auth disabled has nothing to log into and says so only
    // when we try. Treat that as authless and clone without auth; rethrow a
    // real login failure.
    if (!isAuthlessError(loginErr)) throw loginErr;
  }
}
