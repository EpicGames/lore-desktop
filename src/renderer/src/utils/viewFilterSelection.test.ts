// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  EMPTY_SELECTIONS,
  getCheckState,
  isPathIncluded,
  seedSelectionsFromOutOfViewPaths,
  setCheckState,
} from "./viewFilterSelection";

describe("getCheckState", () => {
  it("defaults every path to checked when nothing was ever touched", () => {
    expect(getCheckState(EMPTY_SELECTIONS, "")).toBe(true);
    expect(getCheckState(EMPTY_SELECTIONS, "Engine/Source")).toBe(true);
  });

  it("reflects an explicit choice at the exact path", () => {
    const selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    expect(getCheckState(selections, "Engine")).toBe(false);
  });

  it("inherits the nearest explicit ancestor when the path itself was never touched", () => {
    const selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    expect(getCheckState(selections, "Engine/Source")).toBe(false);
    expect(getCheckState(selections, "Engine/Source/Runtime")).toBe(false);
  });

  it("a nearer explicit choice overrides a farther ancestor's", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    selections = setCheckState(selections, "Engine/Source", true);
    expect(getCheckState(selections, "Engine")).toBe("indeterminate");
    expect(getCheckState(selections, "Engine/Source")).toBe(true);
    expect(getCheckState(selections, "Engine/Source/Runtime")).toBe(true);
  });

  it("is indeterminate when a descendant disagrees with the inherited value", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      true
    );
    expect(getCheckState(selections, "Plugins")).toBe("indeterminate");
    expect(getCheckState(selections, "Plugins/GameFeatures")).toBe(
      "indeterminate"
    );
    expect(getCheckState(selections, "Plugins/GameFeatures/WeaponsCore")).toBe(
      true
    );
    // A sibling of the re-included folder still inherits the excluded parent.
    expect(getCheckState(selections, "Plugins/GameFeatures/Other")).toBe(false);
  });

  it("is not indeterminate when every descendant agrees with the inherited value", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    selections = setCheckState(selections, "Engine/Source", false);
    expect(getCheckState(selections, "Engine")).toBe(false);
  });

  it("the root path behaves like any other node", () => {
    const selections = setCheckState(EMPTY_SELECTIONS, "", false);
    expect(getCheckState(selections, "")).toBe(false);
    expect(getCheckState(selections, "Engine")).toBe(false);
  });
});

describe("isPathIncluded", () => {
  it("defaults to included when nothing was ever touched", () => {
    expect(isPathIncluded(EMPTY_SELECTIONS, "Engine/Source/file.uasset")).toBe(
      true
    );
  });

  it("is excluded under a dropped ancestor folder", () => {
    const selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    expect(isPathIncluded(selections, "Engine/Source/file.uasset")).toBe(false);
  });

  it("is included again under a re-included folder inside a dropped one", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      true
    );
    expect(
      isPathIncluded(selections, "Plugins/GameFeatures/WeaponsCore/file.txt")
    ).toBe(true);
    // A sibling of the re-included folder still inherits the dropped parent.
    expect(
      isPathIncluded(selections, "Plugins/GameFeatures/Other/file.txt")
    ).toBe(false);
  });

  it("is excluded again under a nested drop inside a re-included folder", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "", false);
    selections = setCheckState(selections, "Content", true);
    selections = setCheckState(selections, "Content/Characters", false);
    expect(isPathIncluded(selections, "Content/readme.txt")).toBe(true);
    expect(isPathIncluded(selections, "Content/Characters/hero.uasset")).toBe(
      false
    );
  });
});

describe("setCheckState", () => {
  it("clears descendant overrides when a folder is toggled", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine/Source", true);
    selections = setCheckState(selections, "Engine", false);
    // Re-expanding Engine/Source later must not resurrect the stale override.
    expect(getCheckState(selections, "Engine/Source")).toBe(false);
    expect(getCheckState(selections, "Engine")).toBe(false);
  });

  it("does not clear a sibling's override", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    selections = setCheckState(selections, "Plugins", false);
    selections = setCheckState(selections, "Engine", true);
    expect(getCheckState(selections, "Plugins")).toBe(false);
  });

  it("leaves EMPTY_SELECTIONS untouched (immutable)", () => {
    setCheckState(EMPTY_SELECTIONS, "Engine", false);
    expect(Object.keys(EMPTY_SELECTIONS)).toHaveLength(0);
  });

  it("returns to truly empty selections when a folder is unchecked then checked again", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    selections = setCheckState(selections, "Engine", true);
    // Not just checked: no vestigial entry left to serialize into a
    // redundant "!/Engine" rule — this must equal Everything exactly.
    expect(Object.keys(selections)).toHaveLength(0);
  });

  it("omits an override that only restates what a parent's exclude already implies", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      true
    );
    // Re-including WeaponsCore then excluding it again restates the
    // inherited (excluded) state — no override should remain for it.
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      false
    );
    expect(selections).toEqual({ Plugins: false });
  });
});

describe("seedSelectionsFromOutOfViewPaths", () => {
  it("returns Everything (no exclusions) for an empty list", () => {
    expect(seedSelectionsFromOutOfViewPaths([])).toEqual(EMPTY_SELECTIONS);
  });

  it("excludes each reported path", () => {
    const selections = seedSelectionsFromOutOfViewPaths([
      "Plugins/GameFeatures",
      "Content",
    ]);
    expect(getCheckState(selections, "Plugins/GameFeatures")).toBe(false);
    expect(getCheckState(selections, "Content")).toBe(false);
    expect(getCheckState(selections, "Engine")).toBe(true);
  });

  it("leaves a sibling of an excluded folder checked", () => {
    const selections = seedSelectionsFromOutOfViewPaths(["Plugins/Other"]);
    expect(getCheckState(selections, "Plugins")).toBe("indeterminate");
    expect(getCheckState(selections, "Plugins/GameFeatures")).toBe(true);
  });
});
