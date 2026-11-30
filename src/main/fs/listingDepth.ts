// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The renderer lists one level at a time. Its depth is untrusted, and an
// unclamped one walks the whole repository in a single reply.
export const MAX_LISTING_DEPTH = 1;

export function clampListingDepth(level: unknown): number {
  const depth = typeof level === "number" && Number.isFinite(level) ? level : 0;
  return Math.min(Math.max(0, Math.floor(depth)), MAX_LISTING_DEPTH);
}
