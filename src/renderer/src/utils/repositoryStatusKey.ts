// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreRepositoryStatusArgs } from "@lore-vcs/sdk/types/args";

// Canonical queue key for a repositoryStatus read. Sorting the arg entries
// makes the key independent of property order, so reads with the same flags
// dedup while different flags (scan/no-scan/count/scoped paths) stay distinct.
export function repositoryStatusKey(
  repositoryPath: string,
  statusArgs: LoreRepositoryStatusArgs
): string {
  // Sort keys for a stable string.
  const sortedEntries = Object.entries(statusArgs as Record<string, unknown>)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    // `paths` is an unordered set of scopes to the SDK, and callers build it
    // from selection order, so two reads over the same scopes would otherwise
    // miss each other. Sorted and deduped (copy — never mutate the caller's
    // array). It is the only array on LoreRepositoryStatusArgs; any future
    // order-carrying array must not be normalised here.
    .map(([key, value]) =>
      key === "paths" && Array.isArray(value)
        ? [key, [...new Set(value as string[])].sort()]
        : [key, value]
    );

  const canonical = JSON.stringify(Object.fromEntries(sortedEntries));
  return `repositoryStatus:${repositoryPath}:${canonical}`;
}
