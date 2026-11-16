// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Best-effort canonicalisation for repository paths in renderer code. The
// renderer can't access the filesystem, so this only handles the cases that
// don't require disk lookups: duplicate separators and a trailing separator.
// Main-process callers should use `src/main/utils/normalizeRepositoryPath.ts`
// instead — it additionally resolves symlinks and case differences via
// `fs.realpathSync.native`. All new paths flow through main first, so the
// renderer's role here is limited to migrating legacy persisted state.
export function normalizeRepositoryPath(p: string): string {
  if (!p) return p;
  let s = p.replace(/\/{2,}/g, "/").replace(/\\{2,}/g, "\\");
  const last = s[s.length - 1];
  if (s.length > 1 && (last === "/" || last === "\\")) {
    s = s.slice(0, -1);
  }
  return s;
}
