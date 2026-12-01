// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Whether a path shapes a real repository: the on-disk marker first (cheap,
// and fakeable by creating a `.lore`/`.urc` folder anywhere), then a
// short-lived cache of paths the SDK already verified, then the SDK itself
// (timeout-bounded so a dead network share can't hang every caller). Passing
// either only proves the path is *some* real repository, not one this caller
// was granted — callers (admission, activation, the renderer-targeted IPC
// gate) decide authorization themselves. One copy, so there's one cache to
// write, read, and evict.

import { isRepositoryWithTimeout } from "./isRepositoryWithTimeout";
import { normalizeRepositoryPath } from "./normalizeRepositoryPath";
import { hasRepositoryMarker } from "./repositoryMarker";

// Keyed by normalized path, a user-controlled string — Object.create(null)
// avoids prototype-name collisions (e.g. a folder named "constructor").
const VERIFIED_ROOT_CACHE_TTL_MS = 5 * 60_000;
const verifiedRootCache: Record<string, number> = Object.create(null);

function isFreshlyVerifiedRoot(normalizedPath: string): boolean {
  const verifiedAt = verifiedRootCache[normalizedPath];
  return (
    verifiedAt !== undefined &&
    Date.now() - verifiedAt < VERIFIED_ROOT_CACHE_TTL_MS
  );
}

export async function isRepositoryRoot(
  repoPath: string,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<boolean> {
  if (hasRepositoryMarker(repoPath)) return true;
  const normalized = normalizeRepositoryPath(repoPath);
  if (isFreshlyVerifiedRoot(normalized)) return true;
  if (!(await isRepositoryWithTimeout(repoPath, isRepository))) return false;
  verifiedRootCache[normalized] = Date.now();
  return true;
}

// Called on a successful DELETE_REPOSITORY so a folder recreated at the same
// path within the TTL above is re-verified rather than waved through on the
// deleted folder's stale "yes".
// shortcut: a deletion the app never sees (Finder, CLI, another instance)
// still leaves the stale entry until the TTL expires; upgrade to binding
// cache entries to folder identity (dev/inode) if that gap bites in practice.
export function evictVerifiedRoot(rawPath: unknown): void {
  if (typeof rawPath !== "string" || !rawPath) return;
  delete verifiedRootCache[normalizeRepositoryPath(rawPath)];
}
