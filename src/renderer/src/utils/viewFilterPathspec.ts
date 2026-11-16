// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Maps ViewFilterSelections to Lore's view-file syntax (`**` plus
// root-anchored `!/<path>` lines) directly, since both resolve a path via
// its nearest ancestor override — no second model to reconcile.

import { EMPTY_SELECTIONS, setCheckState } from "./viewFilterSelection";

import type { ViewFilterSelections } from "./viewFilterSelection";

// Lore treats these as glob syntax with escaping unverified — rejects a
// line Lore would refuse or misread,
// until the tree UI blocks these names itself.
const RESERVED_PATTERN_CHARS = /[*?[\]{}\\!]/;

function assertSafePathSegment(segment: string): void {
  if (
    RESERVED_PATTERN_CHARS.test(segment) ||
    segment.startsWith("#") ||
    segment.startsWith(" ")
  ) {
    throw new Error(
      `View-filter path segment "${segment}" uses a reserved pattern character, or a leading '#' or space; escaping it is not yet supported.`
    );
  }
}

function assertSafePath(path: string): void {
  if (path === "") return;
  for (const segment of path.split("/")) assertSafePathSegment(segment);
}

// Exposed so the free-text pane can validate "Load file..." and typed text
// before it reaches the tree or the SDK — free text bypasses the tree's own
// guard (ref 25251).
export function isSafeViewFilterPath(path: string): boolean {
  try {
    assertSafePath(path);
    return true;
  } catch {
    return false;
  }
}

// Checks every rule line uniformly, regardless of shape (root-anchored,
// name-only re-include, or anything else) — used both by
// parseViewFilterPathspec and by callers that seed a view straight from
// already-split rules without going through the tree at all (the clone
// dialog's "Load file..." and named-view selection). Those callers' lines
// are unfiltered raw file content (splitViewFileContent only drops blank
// lines), so blank and `#` comment lines are skipped here the same way
// parseViewFilterPathspec's own tokenizer skips them, rather than
// misreading a comment's prose as an unsafe path. Strips a single leading
// `!` first (the re-inclusion marker, itself one of the reserved
// characters) since it isn't part of the path. Returns the first unsafe
// line, or undefined.
export function findUnsafeViewFilterLine(
  lines: readonly string[]
): string | undefined {
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#") || trimmed === "**") {
      continue;
    }
    const pathPortion = trimmed.startsWith("!") ? trimmed.slice(1) : trimmed;
    if (!isSafeViewFilterPath(pathPortion)) return line;
  }
  return undefined;
}

// Ordinal sort: a descendant's path is its ancestor's plus "/more", so
// this groups each override right after its parent and still keeps
// ancestors before descendants (localeCompare isn't guaranteed to).
function byPath(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Returns "" for the all-included "Everything" view. Callers decide what
// to do with that: the switch dialog sends it as an explicit empty view
// (lore.ts still writes the file); only a flow that doesn't touch the view
// at all (the plain Sync button) omits the `view` argument instead.
export function serializeViewFilterSelections(
  selections: ViewFilterSelections
): string {
  const paths = Object.keys(selections).sort(byPath);
  const lines: string[] = [];

  for (const path of paths) {
    assertSafePath(path);
    const checked = selections[path];

    if (path === "") {
      // Root defaults to checked (DEFAULT_CHECKED), so `true` is a no-op;
      // `false` is the universal exclude every later line re-includes from.
      if (!checked) lines.push("**");
      continue;
    }

    lines.push(checked ? `!/${path}` : `/${path}`);
  }

  return lines.join("\n");
}

export interface ParsedViewFilterPathspec {
  // Present only when every non-blank line is one the tri-state tree can
  // itself produce (`**` first, then bare `/path`/`!/path` lines); absent
  // otherwise (comments, name-only re-inclusion, a late `**`, unsafe paths).
  //
  // Does not re-verify hierarchical order: lines not ancestor-before-
  // descendant still parse but can produce a mismatched tree. Round-trips
  // this module's own output; not a general pathspec interpreter.
  selections?: ViewFilterSelections;
  // Count of non-blank, non-comment lines, for "Custom view: n rules"
  // regardless of whether `selections` could be derived.
  ruleCount: number;
  // The first `/path`/`!/path` line whose path has a reserved pattern
  // character — unlike other untree-representable lines (name-only
  // re-include, a late `**`), Lore's handling of these is unverified
  // (RESERVED_PATTERN_CHARS) and can silently do nothing. Undefined
  // otherwise.
  unsafeLine?: string;
}

// Inverse of serializeViewFilterSelections, for keeping the tree in sync
// with manually edited or loaded text.
export function parseViewFilterPathspec(
  text: string
): ParsedViewFilterPathspec {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  let selections: ViewFilterSelections = EMPTY_SELECTIONS;
  // Once any line fails representability, selections is discarded anyway —
  // but the scan keeps going regardless, so an earlier merely-unrepresentable
  // line (e.g. a name-only re-include) can't hide a later unsafe one and let
  // it through unflagged.
  let representable = true;
  const unsafeLine = findUnsafeViewFilterLine(lines);
  if (unsafeLine !== undefined) representable = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line === "**") {
      // Only representable as the very first rule — Lore's own "closer/
      // later wins" semantics make a mid-stream `**` meaningless for a
      // folder-granular tri-state tree, and the serializer never emits one.
      if (i !== 0) {
        representable = false;
        continue;
      }
      selections = setCheckState(selections, "", false);
      continue;
    }

    const reinclude = /^!\/(.+)$/.exec(line);
    const exclude = /^\/(.+)$/.exec(line);
    const path = reinclude?.[1] ?? exclude?.[1];
    if (path === undefined) {
      representable = false;
      continue;
    }

    if (representable) {
      selections = setCheckState(selections, path, Boolean(reinclude));
    }
  }

  if (!representable) {
    return unsafeLine === undefined
      ? { ruleCount: lines.length }
      : { ruleCount: lines.length, unsafeLine };
  }

  return { selections, ruleCount: lines.length };
}
