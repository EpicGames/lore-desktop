// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Strips the trailing " | <ErrorVariant>(...)" technical suffix the SDK
// appends. Shared so both main (synthesizing errorMessage) and renderer
// (parsing server errors) use the same logic.
export function stripVariantSuffix(message: string): string {
  const idx = message.indexOf(" | ");
  return idx === -1 ? message : message.slice(0, idx);
}

// Strips the trailing Rust source location (" at ...create.rs:23:1").
export function stripLocationSuffix(message: string): string {
  return message.replace(/\s+at\s+\S+:\d+(?::\d+)?\s*$/, "");
}

// UEFN projects use Oodle compression (Lore moved to zstd), so reading their
// staged state fails on import/open/status with one of two SDK messages:
//   - "deserializing current and staged state: Failed to read state data"
//   - "...encountered an Oodle compressed fragment but this client was built
//      without Oodle support"
// Detection is by message string because there's no SDK error-code enum for
// this: the ERROR event only has { errorType, errorInner }, and errorType is a
// generic 0xFFFFFFFF sentinel shared with unrelated failures. Matches how the
// codebase discriminates other lore errors (auth, clone-abort).
const UEFN_ERROR_FINGERPRINTS = ["oodle", "failed to read state data"] as const;

// Extracts a message from any thrown/rejected value. RTK's .unwrap() rejects
// with a SerializedError (plain { name, message }), NOT an Error instance, so
// `instanceof Error` fails at .unwrap() catch sites. Read `.message`
// structurally since both shapes expose it.
export function getErrorMessage(error: unknown): string | undefined {
  if (typeof error === "string") return error;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return undefined;
}

export function isUefnUnsupportedError(message: string | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return UEFN_ERROR_FINGERPRINTS.some((fingerprint) =>
    lower.includes(fingerprint)
  );
}

// Main's refusal for a path without .lore/.urc; shared so the check can't drift.
export const NOT_A_REPOSITORY_ERROR = "not a repository";

export function isMissingRepositoryMetadataError(
  message: string | undefined
): boolean {
  return Boolean(message?.includes(`: ${NOT_A_REPOSITORY_ERROR}: `));
}

// Main's refusal when the virtualized-repository SDK check (repositoryRoot.ts)
// timed out or errored, rather than reporting a genuine "not a repository" —
// unlike NOT_A_REPOSITORY_ERROR, this one is worth retrying.
export const REPOSITORY_CHECK_INCONCLUSIVE_ERROR =
  "repository check timed out or failed";

export function isRepositoryCheckInconclusiveError(
  message: string | undefined
): boolean {
  return Boolean(message?.includes(REPOSITORY_CHECK_INCONCLUSIVE_ERROR));
}

// Main's refusals for a call against a repository that isn't the loaded one,
// as after a repository switch or on the home page; shared so they can't drift.
export const NO_REPOSITORY_LOADED_ERROR = "no repository is loaded";
export const NOT_THE_LOADED_REPOSITORY_ERROR =
  "repository is not the one loaded";

export function isRepositoryNotLoadedError(
  message: string | undefined
): boolean {
  return Boolean(
    message?.includes(NO_REPOSITORY_LOADED_ERROR) ||
    message?.includes(NOT_THE_LOADED_REPOSITORY_ERROR)
  );
}

// The revision-history walk completes with "Not found" when a revision in a
// branch's lineage isn't resolvable locally or on the relay (e.g. opening a
// branch from the Branch Explorer whose history isn't fully present). The
// streamed entries are still valid, so callers treat it as a partial result.
export function isNotFoundError(message: string | undefined): boolean {
  if (!message) return false;
  return message.toLowerCase().includes("not found");
}

// Lore's generic internal refusal for an SWFS instance whose machine isn't
// relaying calls to the service, reused by unrelated refusals too (e.g. an
// actually-deleted repository fails the same way). Matching this alone is
// NOT enough to show an SWFS-relay banner: only do so for a path already
// known by other means to be a registered SWFS instance, or a removed
// repository gets this message instead of its own.
export const SWFS_RELAY_REQUIRED_ERROR = "repository not found";

export function isSwfsRelayRequiredMessage(
  message: string | undefined
): boolean {
  if (!message) return false;
  return message.toLowerCase().includes(SWFS_RELAY_REQUIRED_ERROR);
}

// Lore error 44: a locally changed file differs from the incoming revision.
// Fingerprinted by message because it reaches callers as Rust source paths.
export function isLocalModificationsError(
  message: string | undefined
): boolean {
  if (!message) return false;
  return message
    .toLowerCase()
    .includes("local modifications prevent synchronization");
}

// A long clone's transport can drop mid-stream (idle/keepalive lapse) rather
// than the server rejecting the call; the same call would likely succeed a
// moment later, so unlike auth or not-found failures it is worth retrying.
const TRANSIENT_CONNECTION_FINGERPRINTS = [
  "not connected to remote",
  "failed sending command",
] as const;

export function isTransientConnectionError(
  message: string | undefined
): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return TRANSIENT_CONNECTION_FINGERPRINTS.some((fingerprint) =>
    lower.includes(fingerprint)
  );
}
