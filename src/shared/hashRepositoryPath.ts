// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Non-cryptographic FNV-1a 64-bit hash, hex-encoded. Used purely as a stable,
// OS-safe map key for repositories so we don't have to URL-encode paths or
// reason about case/separator differences when paths flow through routes.
// Shared so main's known-repositories registry keys entries exactly as the
// renderer's list does.
export const hashRepositoryPath = (path: string): string => {
  let hash = 0xcbf29ce484222325n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < path.length; i++) {
    hash ^= BigInt(path.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & mask;
  }
  return hash.toString(16).padStart(16, "0");
};
