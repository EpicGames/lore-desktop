// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { ulid } from "ulid";

import { isAuthlessError } from "./authResult";

import type { LoreAuthLoginInteractiveArgs } from "@lore-vcs/sdk/types/args";

// Shared by any thunk that calls a remote `loreLibCall` directly
// (repositoryClone, the bare-clone bootstrap) so the caller's real invoke runs
// with a usable login.
//
// reuseSession makes lore return the stored login while its session is valid
// and open the browser only otherwise. A local authLocalUserInfo check can't
// stand in for it: before a clone there is no repository to resolve the auth
// service from, and the server URL is not the auth URL the identity is stored
// under, so that check never finds the token.
//
// No signal param: authLoginInteractive never runs in a worker
// (@shared/loreWorker), so nothing here is actually cancellable — the caller
// checks signal.aborted once this resolves instead.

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
  try {
    await awaitLoreInvoke<LoreAuthLoginInteractiveArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "authLoginInteractive",
        repositoryPath: "",
        loreLibArgs: {
          noBrowser: false,
          remoteUrl: serverUrl,
          reuseSession: true,
        },
      },
    });
  } catch (loginErr) {
    // A server with auth disabled has nothing to log into and says so only
    // when we try. Treat that as authless and clone without auth; rethrow a
    // real login failure.
    if (!isAuthlessError(loginErr)) throw loginErr;
  }
}
