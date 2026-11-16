// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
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
