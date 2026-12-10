// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { lore } from "@lore-vcs/sdk";
import type { LoreGlobalArgs } from "@lore-vcs/sdk/types/args";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

type AllMethodNames<T> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [K in keyof T]: NonNullable<T[K]> extends (...args: any[]) => any ? K : never;
}[keyof T];

export type InvokeArguments<T = unknown> = {
  commandId: string;
  loreLibCall: AllMethodNames<typeof lore>;
  loreGlobalArgs?: Omit<LoreGlobalArgs, "repositoryPath">;
  loreLibArgs: T;
  repositoryPath: string;
  metadata?: unknown;
  // View-filter pathspec lines. Main writes these to a throwaway file and
  // sets `view` from it — renderer-supplied `view` is never trusted
  // directly (see writeViewFile in src/main/lore/viewFile.ts).
  viewRules?: readonly string[];
  // Renderer marks in high-resolution epoch ms (performance.timeOrigin +
  // performance.now()). Diagnostic only: main never trusts them for decisions.
  enqueuedAt?: number;
  requestedAt?: number;
  // Links the command to an operation; main keeps it only for ids it issued to
  // this sender, and strips it before anything reaches the SDK or a worker.
  operationId?: string;
  // Whether a person asked for this or the app issued it on its own; main
  // falls back to a per-command default. Stripped before the SDK sees args.
  trigger?: "user" | "background";
};

// Global args the renderer may not choose, dropped from every invoke whatever
// the command. Each is a decision that belongs to main:
//
//   workingDirectory — what lorelib resolves a call's relative paths against,
//     and, with no repositoryPath, where it goes looking for a repository. Left
//     in place it is `repositoryPath` under another name.
//
//   trustRemote — makes payloads fetched from the remote skip hashing, so a
//     renderer that sets it turns the integrity check off for everything the
//     SDK downloads into the repository.
//
//   identityToken / accessToken — run the call with a credential the caller
//     supplied instead of the one in the secure token store.
//
//   correlationId — ties the SDK's log lines to one command; main mints it per
//     command, so a renderer value could forge or merge another command's trail.
//
// The key is deleted rather than set falsy: a zero-initialized field is the
// SDK's "do not trust / no external credential" case.
export const UNTRUSTED_GLOBAL_ARGS = [
  "workingDirectory",
  "trustRemote",
  "identityToken",
  "accessToken",
  "correlationId",
] as const;

// Single source of the SDK's global args for both forwarders (in-process
// lore.ts and the utilityProcess loreWorker.ts), so they can't drift apart.
//
// This function strips UNTRUSTED_GLOBAL_ARGS only. The top-level repositoryPath
// and path arguments are confined by the main-process policy (loreInvokePolicy,
// resolveRepositoryPathArgs) before the call runs. Dropping UNTRUSTED_GLOBAL_ARGS
// again here keeps both lanes safe if a caller ever skips the policy.
//
// "" is normalized to undefined: the native binding treats
// only null/undefined as "no repository", so an empty string is searched for
// starting at the process cwd — the install directory in a packaged app —
// which fails and logs a spurious "Repository not found". Callers with no
// repository context yet (remote repository list, clone, authUserInfo before a
// repository is loaded) pass "", which is never a real path.
//
// correlationId arrives as its own parameter, never through loreGlobalArgs,
// so the strip above it cannot remove main's value.
export function buildLoreGlobalArgs(
  args: InvokeArguments,
  correlationId?: string
): LoreGlobalArgs {
  const globalArgs: Record<string, unknown> = {
    ...(args.loreGlobalArgs || {}),
  };
  for (const key of UNTRUSTED_GLOBAL_ARGS) {
    delete globalArgs[key];
  }
  if (correlationId) {
    globalArgs.correlationId = correlationId;
  }
  return {
    ...globalArgs,
    repositoryPath: args.repositoryPath || undefined,
  } as LoreGlobalArgs;
}

// Synthesized by main process from COMPLETE / ERROR / ERROR-level LOG events.
// Replaces the previous LoreEvent[] return — main no longer buffers events.
export type LoreInvokeResult = {
  status: number;
  errorMessage?: string;
  // The command was cancelled (lore:invoke:cancel or worker teardown) rather than
  // failing on its own. First-class so callers never have to fingerprint
  // errorMessage — a genuine SDK error containing "abort" must not be
  // mistaken for a user cancel.
  cancelled?: boolean;
};

export type CorrelatedEvent<T, M = unknown> = {
  commandId: string;
  event: T;
  metadata: M;
};

// Batched counterpart of CorrelatedEvent, for the streaming reducers.
export type CorrelatedEvents<T, M = unknown> = {
  commandId: string;
  events: T[];
  metadata: M;
};

// One IPC message per flush window, not per streamed event. Every event in a
// batch shares a command, so commandId/metadata are hoisted out and the
// structured clone happens once per batch.
export type IpcLoreEventBatch = {
  commandId: string;
  events: LoreEvent[];
  metadata?: unknown;
};

export type InProgressCommand = {
  args: InvokeArguments;
  // Display only. Start order comes from startSeq: createdAt has millisecond
  // resolution, so commands started in the same tick tie.
  createdAt: string;
  // Monotonic start counter for this main-process run.
  startSeq: number;
  // Buffered tail of the command's events. The console only receives live
  // events while it is expanded, so without these a command already running
  // when it opens would show an empty row until its next event arrives.
  events: LoreEvent[];
};
