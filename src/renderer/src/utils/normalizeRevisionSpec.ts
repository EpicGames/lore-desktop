// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const FULL_HASH = /^[0-9a-f]{64}$/i;

// Lore refuses a bare branch name as a revision argument (confirmed against
// a real server: "revision not found: <branch> ... Invalid revision
// signature") — it must be qualified as `<branch>@latest` or
// `[branch]@<number>`. A full 64-character hash needs no qualification.
// Lore has refused short/abbreviated hashes since 0.10.0, so anything
// shorter than a full hash is treated as a branch name too — surfaced via
// the "Start from" placeholder rather than special-cased here.
// Returns the input unchanged if it's empty, already has an `@`, or is a
// full hash; otherwise appends `@latest`.
export function normalizeRevisionSpec(input: string): string {
  const trimmed = input.trim();
  if (!trimmed || trimmed.includes("@") || FULL_HASH.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}@latest`;
}
