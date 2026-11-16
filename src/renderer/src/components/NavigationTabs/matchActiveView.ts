// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The candidate path the URL is "on": exact match, else a segment-bounded
// child route (/branches/new matches /branches, /branches-archive does not).
export function matchActiveView(
  currentPath: string,
  candidatePaths: readonly string[]
): string | null {
  const exact = candidatePaths.find((c) => c === currentPath);
  if (exact !== undefined) return exact;
  return candidatePaths.find((c) => currentPath.startsWith(`${c}/`)) ?? null;
}
