// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shape check for a repository path from the renderer. Shape only: whether the
// path is a repository is a separate question (hasRepositoryMarker), and
// neither answer authorises anything inside it.

import path from "path";

// Traversal segments are refused outright rather than normalized away: a
// repository path has no containing root to resolve against, so `..` can only
// reach a folder the caller was never offered.
const hasTraversalSegment = (candidate: string): boolean =>
  candidate.split(/[\\/]+/).includes("..");

export function isSafeRepositoryPathShape(
  candidate: unknown
): candidate is string {
  if (typeof candidate !== "string" || !candidate) return false;
  // NUL byte makes every fs call throw and truncates paths read as C strings.
  if (candidate.includes("\0")) return false;
  if (!path.isAbsolute(candidate)) return false;
  return !hasTraversalSegment(candidate);
}
