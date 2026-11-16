// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Small pure helpers the switch dialog needs on top of
// viewFilterSelection/viewFilterPathspec — kept here, not inline in the
// component, so they're testable without rendering anything.

import {
  parseViewFilterPathspec,
  serializeViewFilterSelections,
} from "./viewFilterPathspec";
import {
  EMPTY_SELECTIONS,
  isPathIncluded,
  seedSelectionsFromOutOfViewPaths,
  setCheckState,
} from "./viewFilterSelection";

import type { ViewFilterSelections } from "./viewFilterSelection";
import type { RepositoryView } from "@renderer/state/slices/repositoryViewSlice";

export function selectionsToRules(selections: ViewFilterSelections): string[] {
  const text = serializeViewFilterSelections(selections);
  return text.length > 0 ? text.split("\n") : [];
}

// Tree-shaped rules exclude something only if they leave an override
// (setCheckState drops redundant ones). Anything else — globs, name-only
// patterns — can't be resolved to folders here, so it counts as excluding.
export function viewRulesExcludeAnything(rules: readonly string[]): boolean {
  const { selections, ruleCount } = parseViewFilterPathspec(rules.join("\n"));
  if (ruleCount === 0) return false;
  return selections ? Object.keys(selections).length > 0 : true;
}

// Rules as the switch dialog's editor holds them: tree-shaped rules in the
// serializer's canonical form, anything else trimmed with blank lines dropped.
function normalizeViewRules(rules: readonly string[]): string[] {
  const { selections } = parseViewFilterPathspec(rules.join("\n"));
  if (selections) return selectionsToRules(selections);
  return rules.map((line) => line.trim()).filter((line) => line.length > 0);
}

// Where the switch dialog and Add to view start from. The view file Lore
// keeps is the active view; the saved record only names it, so it is used
// only while its rules still match that file (not after, say, a CLI sync).
// Without a read view file, the record, then outOfViewPaths, stand in.
export function chooseStartingRepositoryView(
  savedView: RepositoryView | undefined,
  activeViewRules: readonly string[] | null | undefined,
  outOfViewPaths: readonly string[]
): RepositoryView {
  // null means no view file (the whole repository). Lore only reports paths
  // out of view under a view, so with any present the null is out of date
  // (a file created later that couldn't be read keeps the stored null).
  const activeRules =
    activeViewRules === null
      ? outOfViewPaths.length > 0
        ? undefined
        : []
      : activeViewRules;

  if (activeRules) {
    if (
      savedView &&
      rulesEqual(
        normalizeViewRules(savedView.rules),
        normalizeViewRules(activeRules)
      )
    ) {
      return savedView;
    }
    return {
      kind: viewRulesExcludeAnything(activeRules) ? "custom" : "whole",
      name: null,
      rules: [...activeRules],
    };
  }

  if (savedView) return savedView;
  return {
    kind: outOfViewPaths.length > 0 ? "custom" : "whole",
    name: null,
    rules: selectionsToRules(seedSelectionsFromOutOfViewPaths(outOfViewPaths)),
  };
}

export interface DroppedFolders {
  // Repo-relative folder paths the candidate view would drop — exactly the
  // serializer's own `/path` exclude lines (not `!/path` re-includes). Used
  // to scope the pre-apply local-changes scan.
  droppedFolders: string[];
  // True when the candidate view starts from a root `**` exclude: "dropped
  // folders" isn't a short enumerable list there, so the local-changes check
  // scans the whole repository instead of just these paths.
  scanEverything: boolean;
}

export function getDroppedFolders(rules: readonly string[]): DroppedFolders {
  return {
    scanEverything: rules.includes("**"),
    droppedFolders: rules
      .filter((line) => line.startsWith("/") && !line.startsWith("!/"))
      .map((line) => line.slice(1)),
  };
}

// Order-sensitive on purpose: both sides come from the same serializer (or a
// file this UI itself wrote), so a real "no changes" case is byte-identical,
// not just set-equal.
export function rulesEqual(
  a: readonly string[],
  b: readonly string[]
): boolean {
  if (a.length !== b.length) return false;
  return a.every((line, i) => line === b[i]);
}

// Widens a view by one path (the out-of-view file card's "Add to view",
// ref 25652), reusing the dialog's own tri-state model instead of
// hand-rolling a second way to edit a view file.
//
// Falls back to the dialog's own outOfViewPaths reconstruction when no view
// is recorded yet, or when the recorded one is stale relative to
// outOfViewPaths — e.g. a view the SDK applied outside the dialog (restart
// recovery; a CLI sync) that repositoryViewSlice never saw. A cached view
// missing a real exclusion would otherwise silently drop it from the
// rewritten rules on the very next Add to view. Returns null when the
// rules aren't representable in the tri-state model (hand-written free
// text) — callers should open the dialog instead.
export function addPathToViewRules(
  currentView: RepositoryView | undefined,
  outOfViewPaths: readonly string[],
  path: string
): string[] | null {
  const seedFromOutOfView = (): ViewFilterSelections | undefined =>
    outOfViewPaths.length > 0
      ? seedSelectionsFromOutOfViewPaths(outOfViewPaths)
      : EMPTY_SELECTIONS;

  if (!currentView) {
    const selections = seedFromOutOfView();
    if (!selections) return null;
    return selectionsToRules(setCheckState(selections, path, true));
  }

  // Unrepresentable free text stays unrepresentable: it's the cached
  // view's own rules we can't parse, not a staleness question yet.
  const cachedParsed = parseViewFilterPathspec(currentView.rules.join("\n"));
  if (!cachedParsed.selections) return null;

  // Stale relative to outOfViewPaths (see header) — reseed rather than
  // silently drop the exclusion the cache doesn't know about.
  const cachedIsStale = outOfViewPaths.some((p) =>
    isPathIncluded(cachedParsed.selections!, p)
  );

  const selections = cachedIsStale
    ? seedFromOutOfView()
    : cachedParsed.selections;
  if (!selections) return null;

  return selectionsToRules(setCheckState(selections, path, true));
}
