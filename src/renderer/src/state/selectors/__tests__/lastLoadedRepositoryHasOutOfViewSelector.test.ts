// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryHasOutOfViewSelector } from "../lastLoadedRepositoryHasOutOfViewSelector";

// resultFunc is the pure combiner createSelector wraps — exercised directly
// so the fixture is a plain string[], not a full RootState.
const hasOutOfView = lastLoadedRepositoryHasOutOfViewSelector.resultFunc as (
  outOfViewPaths: readonly string[]
) => boolean;

describe("lastLoadedRepositoryHasOutOfViewSelector", () => {
  it("returns false when outOfViewPaths is empty", () => {
    expect(hasOutOfView([])).toBe(false);
  });

  it("returns true for an excluded folder", () => {
    expect(hasOutOfView(["Plugins"])).toBe(true);
  });

  // The exact case the folder-count selector misses: a lone excluded file
  // has no folder to count, but the bar
  // must still show so its toggle (and Add to view) stays reachable.
  it("returns true for a lone excluded file", () => {
    expect(hasOutOfView(["secrets.txt"])).toBe(true);
  });

  // ref 25827: a sparse-deleted excluded folder has no tree node at all —
  // reading outOfViewPaths directly is what makes the bar still show.
  it("returns true for a fully sparse-deleted excluded folder with no tree representation", () => {
    expect(hasOutOfView(["Content"])).toBe(true);
  });
});
