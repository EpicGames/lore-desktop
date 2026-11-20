// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// Context shared by every error line for a single Lore invocation.
export type LoreErrorContext = {
  commandId: string;
  loreLibCall: string;
  argsSummary: string;
};

// Cap the serialized params so a single log line never blows up, even if a
// caller passes unexpectedly large args.
export const MAX_ARGS_SUMMARY_LENGTH = 2000;

// Hot-path gate: runs for every streamed event, so it must stay cheap. Only the
// rare error tags do any work beyond a tag comparison.
export function isErrorEvent(event: LoreEvent): boolean {
  switch (event.tag) {
    case LoreEventTag.ERROR:
      return true;
    case LoreEventTag.COMPLETE:
      return event.data.status !== 0;
    case LoreEventTag.LOG:
      return event.data.level === LoreLogLevel.ERROR;
    default:
      return false;
  }
}

const REDACTED_ARG = "[redacted]";

// Matched against the key lowercased with `_` and `-` removed, so `token`,
// `accessToken`, `api_key` and `clientSecret` match but `tokenType` does not.
const CREDENTIAL_KEY =
  /(token|secret|password|passwd|apikey|credentials?|authorization|cookie|privatekey)$/;

const isCredentialKey = (key: string): boolean =>
  CREDENTIAL_KEY.test(key.toLowerCase().replace(/[-_]/g, ""));

// Serialize loreLibArgs once per invocation (memoize at the call site) and cap
// the length. Never throws — unserializable args fall back to a marker. The
// summary lands in the on-disk app log that users attach to bug reports, so
// credential values (authLoginWithToken's `token`) are redacted at any depth.
export function summarizeArgs(
  loreLibArgs: unknown,
  maxLength = MAX_ARGS_SUMMARY_LENGTH
): string {
  let serialized: string;
  try {
    serialized =
      JSON.stringify(loreLibArgs ?? {}, (key, value) =>
        key !== "" && isCredentialKey(key) ? REDACTED_ARG : value
      ) ?? "undefined";
  } catch {
    serialized = "[unserializable]";
  }

  if (serialized.length > maxLength) {
    return `${serialized.slice(0, maxLength)}…(truncated)`;
  }
  return serialized;
}

function errorDetail(event: LoreEvent): string {
  switch (event.tag) {
    case LoreEventTag.ERROR:
      return `ERROR errorType=${event.data.errorType} ${event.data.errorInner}`;
    case LoreEventTag.LOG:
      return `LOG ${event.data.location}: ${event.data.message}`;
    case LoreEventTag.COMPLETE:
      return `COMPLETE failed status=${event.data.status}`;
    default:
      return `tag=${event.tag}`;
  }
}

// Build the enriched log line for an intercepted error event. Only called on the
// rare error path.
export function formatLoreError(
  context: LoreErrorContext,
  event: LoreEvent
): string {
  return (
    `Lore SDK error [${context.loreLibCall}] commandId=${context.commandId} ` +
    `args=${context.argsSummary} | ${errorDetail(event)}`
  );
}

// Build the log line for an abnormally terminated stream (the SDK rejecting
// rather than emitting an error event, before COMPLETE).
export function formatLoreThrow(
  context: LoreErrorContext,
  error: unknown
): string {
  const message =
    error instanceof Error ? error.stack || error.message : String(error);
  return (
    `Lore command stream terminated abnormally [${context.loreLibCall}] ` +
    `commandId=${context.commandId} args=${context.argsSummary} | ${message}`
  );
}
