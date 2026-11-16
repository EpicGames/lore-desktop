// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tri-state selection model for the view-filter checkbox tree. Paths are
// "/"-separated and repo-relative, "" is the root; mirrors Lore's own
// view-file semantics (closer/later wins) so the serializer maps directly onto it.

export type ViewFilterCheckState = boolean | "indeterminate";

export type ViewFilterSelections = Readonly<Record<string, boolean>>;

export const EMPTY_SELECTIONS: ViewFilterSelections = Object.create(null);

// Matches the clone dialog's "Everything (no view)" starting point.
const DEFAULT_CHECKED = true;

function parentPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

function isStrictDescendant(path: string, ofPath: string): boolean {
  return ofPath === "" ? path !== "" : path.startsWith(`${ofPath}/`);
}

// Nearest explicit choice at `path` or an ancestor; DEFAULT_CHECKED if none.
function inheritedState(
  selections: ViewFilterSelections,
  path: string
): boolean {
  let current = path;
  for (;;) {
    if (current in selections) return selections[current];
    if (current === "") return DEFAULT_CHECKED;
    current = parentPath(current);
  }
}

// Whether a path is included under `selections`, via the same nearest-
// ancestor-override resolution the tree/serializer use. Never
// "indeterminate" like getCheckState — a leaf has no descendants to disagree.
export function isPathIncluded(
  selections: ViewFilterSelections,
  path: string
): boolean {
  return inheritedState(selections, path);
}

// `path`'s inherited boolean, unless a strict-descendant override disagrees.
export function getCheckState(
  selections: ViewFilterSelections,
  path: string
): ViewFilterCheckState {
  const own = inheritedState(selections, path);
  for (const key in selections) {
    if (isStrictDescendant(key, path) && selections[key] !== own) {
      return "indeterminate";
    }
  }
  return own;
}

// Also clears every descendant's override, so a collapsed-then-re-expanded
// subtree can't resurface a stale, finer-grained choice.
export function setCheckState(
  selections: ViewFilterSelections,
  path: string,
  checked: boolean
): ViewFilterSelections {
  const next: Record<string, boolean> = Object.create(null);
  for (const key in selections) {
    if (key !== path && !isStrictDescendant(key, path)) {
      next[key] = selections[key];
    }
  }
  // Omit a redundant override: recording one the ancestor chain already
  // resolves to is a no-op once serialized — e.g. unchecking then
  // re-checking a folder must return cleanly to `{}`, not a vestigial
  // `{ path: true }` that still serializes to a `!/path` rule.
  if (inheritedState(next, path) !== checked) {
    next[path] = checked;
  }
  return next;
}

// Fallback reconstruction for when there is neither a session-remembered
// view nor activeViewRules (the view file Lore keeps on disk, read on
// activating loads) to seed ticks from.
//
// Lossy by construction: outOfViewPaths is usually one entry per excluded
// subtree root, which maps cleanly here. But if the SDK ever also reports
// a path *inside* an excluded folder, that folder reads "indeterminate"
// instead of the "false" the user chose — this list can't tell the two apart.
export function seedSelectionsFromOutOfViewPaths(
  outOfViewPaths: readonly string[]
): ViewFilterSelections {
  let selections: ViewFilterSelections = EMPTY_SELECTIONS;
  for (const path of outOfViewPaths) {
    selections = setCheckState(selections, path, false);
  }
  return selections;
}
