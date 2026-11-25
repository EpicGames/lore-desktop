// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const FAILURE_KINDS = ["unreachable", "needsLogin", "other"] as const;

export type RepositoryListFailureKind = (typeof FAILURE_KINDS)[number];

export interface RepositoryListFailure {
  kind: RepositoryListFailureKind;
  message: string;
}

// Numeric COMPLETE status (not the LoreErrorCode enum), measured against SDK
// 0.14.0. Only a fast path: this is the failure path, where COMPLETE often never
// arrives — an unauthenticated list throws (returnCode 12) without emitting one,
// and awaitLoreInvoke rejects on the invoke reply rather than waiting. The
// caller's resolveOnComplete defers only the SUCCESS path, so it does not make
// status reliable here. Every branch below also fingerprints the message —
// without that, classification would vary run to run.
const COMPLETE_STATUS_DISCONNECTED = 28;

// Measured: DNS failure, refused connection and connect timeout all report this.
const UNREACHABLE_FINGERPRINT = "disconnected from server";

// Named in authResult.ts too: 7 is a token the server rejected (wrong account),
// 12 is auth required with no valid token, 17 a credential refused at connect —
// usually an expired one, which every realm reaches on a timer. 18 (no auth
// endpoint) is deliberately absent: nothing to sign in to.
// 17 also covers genuinely lacking access, indistinguishable locally (the token
// store is keyed by auth URL, and only the server URL is known here). Retrying
// behind a login costs one dismissable prompt; not retrying strands everyone
// whose token expired.
const COMPLETE_STATUS_LOGIN_FIXABLE = [7, 12, 17];

// Wordings vary by lore version (loreLoadRepository keys on "not authenticated").
// Erring generous: a false match costs a dismissable prompt, a miss leaves a
// signed-out user with no way in.
const NEEDS_LOGIN_FINGERPRINTS = [
  "no token stored",
  "not authenticated",
  "not authorized to access repository",
] as const;

// Lore appends "\n  at <file>:<line>" lines carrying build-machine paths, which
// must never reach the UI. stripLocationSuffix handles only a single trailing
// location, so it strips none of a multi-line trail.
function stripSourceTrail(message: string): string {
  return message.split(/\n\s+at\s/)[0].trim();
}

export function classifyRepositoryListFailure(
  status: number | undefined,
  rawMessage: string | undefined
): RepositoryListFailure {
  const message = stripSourceTrail(rawMessage ?? "");
  const lowerMessage = message.toLowerCase();

  // First: a dead server can report a missing token too (it never got far enough
  // to use one), and logging in cannot fix the network.
  if (
    status === COMPLETE_STATUS_DISCONNECTED ||
    lowerMessage.includes(UNREACHABLE_FINGERPRINT)
  ) {
    return { kind: "unreachable", message };
  }
  if (
    (status !== undefined && COMPLETE_STATUS_LOGIN_FIXABLE.includes(status)) ||
    NEEDS_LOGIN_FINGERPRINTS.some((fingerprint) =>
      lowerMessage.includes(fingerprint)
    )
  ) {
    return { kind: "needsLogin", message };
  }
  return { kind: "other", message };
}

// The kind rides on Error.code because createAsyncThunk's serialized rejection
// keeps only name/message/stack/code — rejectWithValue would change what every
// other caller's unwrap() rejects with.
export function getListFailureKind(
  error: unknown
): RepositoryListFailureKind | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { code } = error as { code?: unknown };
  return FAILURE_KINDS.find((kind) => kind === code);
}
