// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryHasActiveViewSelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

const REPO_HASH = "hash-1";

function buildState(
  outOfViewPaths?: string[],
  activeViewRules?: string[] | null
): RootState {
  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: { id: "repo-1", outOfViewPaths, activeViewRules },
      },
    },
  } as unknown as RootState;
}

describe("lastLoadedRepositoryHasActiveViewSelector", () => {
  it("returns false when outOfViewPaths is empty", () => {
    expect(lastLoadedRepositoryHasActiveViewSelector(buildState([]))).toBe(
      false
    );
  });

  it("returns false when outOfViewPaths is absent", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState(undefined))
    ).toBe(false);
  });

  it("returns true when outOfViewPaths has an entry", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState(["weapons"]))
    ).toBe(true);
  });

  // A clean --view clone: nothing out of view exists on disk to report.
  it("returns true when the view file excludes a folder and nothing is out of view on disk", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState([], ["/Audio"]))
    ).toBe(true);
  });

  it("returns true for a view that starts from excluding everything", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(
        buildState([], ["**", "!/Code"])
      )
    ).toBe(true);
  });

  it("returns true for rules it can't resolve to folders", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState([], ["*.uasset"]))
    ).toBe(true);
  });

  it("returns false when the view file excludes nothing", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(
        buildState([], ["# whole repository", ""])
      )
    ).toBe(false);
  });

  it("returns false when there is no view file and nothing is out of view", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState([], null))
    ).toBe(false);
  });

  it("still trusts outOfViewPaths when the view file wasn't read", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(
        buildState(["weapons"], undefined)
      )
    ).toBe(true);
  });

  // An unreadable view file arrives as not read; with nothing out of view on
  // disk there is no evidence of a view, so no pill — and nothing here
  // claims Everything either.
  it("shows no pill when the view file couldn't be read and nothing is out of view", () => {
    expect(
      lastLoadedRepositoryHasActiveViewSelector(buildState([], undefined))
    ).toBe(false);
  });

  it("returns false when there is no last-loaded repository", () => {
    const state = {
      repositories: { lastLoadedRepositoryHash: "", list: {} },
    } as unknown as RootState;

    expect(lastLoadedRepositoryHasActiveViewSelector(state)).toBe(false);
  });
});
