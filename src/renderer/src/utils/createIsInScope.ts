// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A scope path covers itself and everything beneath it, so scoping a status read
// to a folder covers its whole subtree. Ancestor-walk per path (O(path × depth))
// rather than a prefix scan, which would be a paths × scopePaths cross-product —
// a multi-select stage makes both large.
export const createIsInScope = (
  scopePaths: string[]
): ((path: string) => boolean) => {
  // Null-prototype: keys are user-controlled paths.
  const scoped: Record<string, true> = Object.create(null);
  for (const scopePath of scopePaths) {
    scoped[scopePath.endsWith("/") ? scopePath.slice(0, -1) : scopePath] = true;
  }
  return (path) => {
    let p = path;
    while (p) {
      if (scoped[p]) return true;
      const idx = p.lastIndexOf("/");
      p = idx > 0 ? p.slice(0, idx) : "";
    }
    return false;
  };
};
