// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Session cache of CR description images, scoped to the loaded repository's
// Lore id (clones of one repository share it, and so share their images).
// Holds Blobs, not object URLs: each mounted <img> mints and revokes its own
// URL, so evicting an entry can never break an image that is still on screen.
// Outside Redux because Blobs are not serializable state.

export const MAX_CACHED_IMAGE_BYTES = 64 * 1024 * 1024;

// Maps for their insertion order, which gives least-recently-used eviction.
// Keys are `${repositoryId}\0${address}`.
const cached = new Map<string, Blob>();
const pending = new Map<string, Promise<Blob | null>>();
let cachedBytes = 0;
// Bumped by clearDescriptionImageCache so a request started before a clear
// can't write its result into the cache that replaced it.
let generation = 0;
// Only one repository is loaded at a time; opening another drops the
// previous one's images rather than keeping them until evicted.
let currentRepositoryId: string | null = null;

const sameRepository = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

function remember(key: string, blob: Blob) {
  // Returned to the caller but never cached, or it would evict everything.
  if (blob.size > MAX_CACHED_IMAGE_BYTES) return;
  const existing = cached.get(key);
  if (existing) {
    cached.delete(key);
    cachedBytes -= existing.size;
  }
  cached.set(key, blob);
  cachedBytes += blob.size;
  for (const [oldest, oldBlob] of cached) {
    if (cachedBytes <= MAX_CACHED_IMAGE_BYTES) break;
    cached.delete(oldest);
    cachedBytes -= oldBlob.size;
  }
}

export function loadDescriptionImage(
  repositoryId: string,
  address: string
): Promise<Blob | null> {
  if (
    currentRepositoryId === null ||
    !sameRepository(currentRepositoryId, repositoryId)
  ) {
    clearDescriptionImageCache();
    currentRepositoryId = repositoryId;
  }

  const key = `${repositoryId.toLowerCase()}\0${address}`;
  const hit = cached.get(key);
  if (hit) {
    cached.delete(key);
    cached.set(key, hit);
    return Promise.resolve(hit);
  }

  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const requestGeneration = generation;
  const request: Promise<Blob | null> = window.api
    .getRevisionDescriptionImage(address)
    .then(
      (result) =>
        // Main reads its currently loaded repository; a result from any other
        // (a switch raced this request) is discarded, not shown or cached.
        result.ok && sameRepository(result.repositoryId, repositoryId)
          ? new Blob([result.bytes], { type: result.mimeType })
          : null,
      () => null
    )
    .then((blob) => {
      // Only this request's own entry: a newer one may have replaced it.
      if (pending.get(key) === request) pending.delete(key);
      // Failures aren't cached, so a later mount retries a transient error.
      if (blob && requestGeneration === generation) remember(key, blob);
      return blob;
    });

  pending.set(key, request);
  return request;
}

export function clearDescriptionImageCache() {
  cached.clear();
  pending.clear();
  cachedBytes = 0;
  currentRepositoryId = null;
  generation++;
}
