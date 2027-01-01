// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-FileCopyrightText: 2027 TheAngryPit
// SPDX-License-Identifier: MIT

export interface RemoteServer {
  name: string;
  url: string;
}

// Schemes the Lore transport accepts (lore-transport/src/connection.rs): lore /
// lores plus the legacy urc / urcs and grpc / grpcs. new URL() lowercases the
// scheme and appends ":".
export const LORE_TRANSPORT_SCHEMES: ReadonlySet<string> = new Set([
  "lore:",
  "lores:",
  "urc:",
  "urcs:",
  "grpc:",
  "grpcs:",
]);

// A URL the Lore transport can connect to: an allowed scheme and a host. A
// repository path is allowed; callers that need a bare server add that check.
export function isLoreTransportUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  // Opaque inputs like "urc:foo" parse but have no host.
  return LORE_TRANSPORT_SCHEMES.has(url.protocol) && Boolean(url.hostname);
}

// The placeholder remotes the offline create flow writes (loreRepositoryCreate.ts).
// Lore stores remote_url host-only, so the repo-name path is not persisted.
// urcs:// is the legacy scheme used before revision 1135 (ref 21037), which
// switched the placeholder to lores:// and deliberately left existing repos
// unmigrated — so both spellings must still count as local-only.
const LOCAL_ONLY_REMOTE_URLS = ["lores://localhost", "urcs://localhost"];

export function isLocalOnlyRemoteUrl(remoteUrl: string): boolean {
  return LOCAL_ONLY_REMOTE_URLS.includes(
    remoteUrl.trim().toLowerCase().replace(/\/+$/, "")
  );
}

// Lore error 111: a repository created with --offline has no remote to log into.
export const NO_REMOTE_ERROR_MESSAGE = "no remote configured";

export function isNoRemoteError(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.message.toLowerCase().includes(NO_REMOTE_ERROR_MESSAGE)
  );
}
