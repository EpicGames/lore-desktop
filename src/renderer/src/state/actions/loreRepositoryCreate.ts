// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { stripVariantSuffix } from "@shared/loreErrors";
import { ulid } from "ulid";

import { isAuthlessError } from "./authResult";

import type {
  LoreAuthLoginInteractiveArgs,
  LoreRepositoryCreateArgs,
} from "@lore-vcs/sdk/types/args";

interface RepositoryCreateRequest {
  repositoryPath: string;
  repositoryUrl?: string;
  description?: string;
  serverUrl?: string;
  showProgress?: boolean;
}

// The LOG message carries the full server reason wrapped in Rust/gRPC noise:
//   "Failed to create repository on server: status: '<gRPC status>',
//    self: \"<server description>\", metadata: {...} | <ErrorVariant>(...)"
// Extract the gRPC status, translate common cases, else return it as a cleaner
// fallback than the full blob.
export function parseServerError(rawMessage: string): string {
  // Strip the trailing " | <ErrorVariant>(...)" technical suffix.
  const message = stripVariantSuffix(rawMessage);

  // Tolerate quoted (status: 'AlreadyExists') and unquoted (status: AlreadyExists)
  // forms — the surrounding format varies across lore/gRPC versions.
  const statusMatch = message.match(/status:\s*'?([^',]+)'?/);
  const status = statusMatch?.[1]?.trim();

  // gRPC AlreadyExists — matches both the spelled-out status ("…already
  // exists") and the camelCase code ("AlreadyExists").
  if (status && /already\s*exists?/i.test(status)) {
    return "This repository name is already taken.";
  }
  // Other gRPC statuses (PermissionDenied, Unauthenticated, …) — the
  // canonical text is still cleaner than the full message.
  if (status) return status;
  // No gRPC pattern — keep the prefix only, dropping `self:` / metadata.
  return message.split(",")[0];
}

// awaitLoreInvoke rejects with the error message the main process synthesized
// from the stream (ERROR-level LOG preferred over ERROR.errorInner). Parse it
// through parseServerError so we never surface the raw gRPC blob; fall back to
// a generic string when no message is present.
export function errorMessageFromRejection(err: unknown): string {
  const detail = err instanceof Error ? err.message : undefined;
  return detail ? parseServerError(detail) : "Failed to create repository";
}

export function createRepoArgs(
  repositoryPath: string,
  repositoryUrl: string,
  description: string | undefined,
  offline: boolean
) {
  // Local-only repos pass `offline: true`, but the native lib still requires a
  // repositoryUrl with a host: a missing URL is rejected with "required
  // arguments not provided" and a bare name with "URL must include a host
  // name". Callers supply a lores://localhost/<name> placeholder for these.
  // Builds before revision 1135 wrote urcs://localhost/<name> and were left
  // unmigrated, so local-only detection accepts both (see loreLoadRepository).
  //
  // Identity is normally written to .lore/config.toml by auth login, which
  // local-only repos skip; without it commits fail with "No commit identity
  // configured". Persist a generic "local" identity at create time so commits
  // attribute to it (shown verbatim as Creator/Committer — no remote to resolve).
  return {
    commandId: ulid(),
    loreLibCall: "repositoryCreate" as const,
    repositoryPath,
    loreGlobalArgs: offline ? { offline: true, identity: "local" } : undefined,
    loreLibArgs: {
      repositoryUrl,
      description,
    },
  };
}

export const loreRepositoryCreate = createAsyncThunk<
  void,
  RepositoryCreateRequest
>(
  "lore/repositoryCreate",
  async ({ repositoryPath, repositoryUrl, description, serverUrl }) => {
    // Local-only (no server) repos still need a host-bearing URL for the native
    // lib; use a localhost placeholder and create offline.
    const offline = !serverUrl;
    const effectiveUrl =
      repositoryUrl ?? `lores://localhost/${repositoryPath.split("/").pop()}`;

    try {
      await awaitLoreInvoke<LoreRepositoryCreateArgs>({
        args: createRepoArgs(
          repositoryPath,
          effectiveUrl,
          description,
          offline
        ),
        successTags: [LoreEventTag.REPOSITORY_CREATE],
      });
      return;
    } catch (err) {
      // Auth retry: only when a remote server is involved. Otherwise surface
      // the parsed reason from the rejection — no event buffering needed since
      // main already synthesized the message.
      if (!serverUrl) throw new Error(errorMessageFromRejection(err));

      // Create failed on a remote — usually a missing login, so authenticate
      // and retry. But an auth-disabled server has nothing to log into: the
      // login error would mask the real create failure (e.g. name taken), so
      // surface the original error and skip the retry.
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
        // An auth-disabled server has nothing to log into, so surface the
        // original create failure rather than the login error.
        throw new Error(
          errorMessageFromRejection(isAuthlessError(loginErr) ? err : loginErr)
        );
      }
    }

    // Retry the create after interactive login; a failure surfaces the parsed
    // server reason from the rejection.
    try {
      await awaitLoreInvoke<LoreRepositoryCreateArgs>({
        args: createRepoArgs(
          repositoryPath,
          effectiveUrl,
          description,
          offline
        ),
        successTags: [LoreEventTag.REPOSITORY_CREATE],
      });
    } catch (err) {
      throw new Error(errorMessageFromRejection(err));
    }
  }
);
