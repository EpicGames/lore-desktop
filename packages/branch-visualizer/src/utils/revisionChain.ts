// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type RevisionLookup = (
  revisionId: string
) => { parent: readonly string[] } | undefined;

export const chainFrontier = (
  lookup: RevisionLookup,
  tip: string
): string | undefined => {
  if (!lookup(tip)) return undefined;
  const visited: Record<string, true> = Object.create(null);
  let current = tip;
  for (;;) {
    visited[current] = true;
    const next = lookup(current)?.parent[0];
    if (!next || visited[next] || !lookup(next)) return current;
    current = next;
  }
};

export const isOnChain = (
  lookup: RevisionLookup,
  from: string,
  target: string
): boolean => {
  if (!lookup(target)) return false;
  const visited: Record<string, true> = Object.create(null);
  let current: string | undefined = from;
  while (current && !visited[current]) {
    if (current === target) return true;
    visited[current] = true;
    current = lookup(current)?.parent[0];
  }
  return false;
};
