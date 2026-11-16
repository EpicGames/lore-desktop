// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  addPathToViewRules,
  chooseStartingRepositoryView,
  getDroppedFolders,
  rulesEqual,
  selectionsToRules,
} from "./repositoryViewRules";
import { EMPTY_SELECTIONS, setCheckState } from "./viewFilterSelection";

import type { RepositoryView } from "@renderer/state/slices/repositoryViewSlice";

describe("selectionsToRules", () => {
  it("returns an empty array for Everything", () => {
    expect(selectionsToRules(EMPTY_SELECTIONS)).toEqual([]);
  });

  it("splits the serialized pathspec into one rule per line", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      true
    );
    expect(selectionsToRules(selections)).toEqual([
      "/Plugins",
      "!/Plugins/GameFeatures/WeaponsCore",
    ]);
  });
});

describe("getDroppedFolders", () => {
  it("returns no dropped folders and scanEverything false for Everything", () => {
    expect(getDroppedFolders([])).toEqual({
      droppedFolders: [],
      scanEverything: false,
    });
  });

  it("collects top-level exclude lines, not re-includes", () => {
    expect(
      getDroppedFolders(["/Plugins", "!/Plugins/GameFeatures/WeaponsCore"])
    ).toEqual({
      droppedFolders: ["Plugins"],
      scanEverything: false,
    });
  });

  it("collects every exclude line when there are several", () => {
    expect(getDroppedFolders(["/Engine", "/Source"])).toEqual({
      droppedFolders: ["Engine", "Source"],
      scanEverything: false,
    });
  });

  it("sets scanEverything and still reports any explicit excludes alongside **", () => {
    expect(
      getDroppedFolders(["**", "!/Content", "/Content/Characters"])
    ).toEqual({
      droppedFolders: ["Content/Characters"],
      scanEverything: true,
    });
  });
});

describe("rulesEqual", () => {
  it("treats two empty arrays as equal", () => {
    expect(rulesEqual([], [])).toBe(true);
  });

  it("treats identical line sequences as equal", () => {
    expect(
      rulesEqual(["/Engine", "!/Engine/Source"], ["/Engine", "!/Engine/Source"])
    ).toBe(true);
  });

  it("treats different lengths as unequal", () => {
    expect(rulesEqual(["/Engine"], ["/Engine", "/Source"])).toBe(false);
  });

  it("treats the same lines in a different order as unequal", () => {
    expect(rulesEqual(["/Engine", "/Source"], ["/Source", "/Engine"])).toBe(
      false
    );
  });

  it("treats a single differing line as unequal", () => {
    expect(rulesEqual(["/Engine"], ["/Source"])).toBe(false);
  });
});

describe("addPathToViewRules", () => {
  it("seeds from outOfViewPaths when no view has been recorded yet, then re-includes the path", () => {
    const rules = addPathToViewRules(
      undefined,
      ["Plugins", "Content/Cinematics"],
      "Plugins"
    );

    // "Plugins" returns cleanly to the default-included state (no override
    // needed), leaving only the other, unrelated exclusion.
    expect(rules).toEqual(["/Content/Cinematics"]);
  });

  it("re-includes a file nested under an excluded folder without re-including the rest of it", () => {
    const rules = addPathToViewRules(
      undefined,
      ["Plugins"],
      "Plugins/GameFeatures/WeaponsCore/readme.md"
    );

    expect(rules).toEqual([
      "/Plugins",
      "!/Plugins/GameFeatures/WeaponsCore/readme.md",
    ]);
  });

  it("uses the recorded view's own rules over outOfViewPaths once a view has been applied", () => {
    const view: RepositoryView = {
      kind: "custom",
      name: null,
      rules: ["/Engine", "/Source"],
    };

    const rules = addPathToViewRules(view, ["Engine", "Source"], "Engine");

    expect(rules).toEqual(["/Source"]);
  });

  it("defaults to Everything as the baseline when there's no view and no outOfViewPaths, so adding is a no-op", () => {
    const rules = addPathToViewRules(undefined, [], "Plugins");

    expect(rules).toEqual([]);
  });

  it("returns null for rules the tri-state tree can't represent, so callers fall back to the dialog", () => {
    const view: RepositoryView = {
      kind: "named",
      name: "LoreViews/art.view",
      // A `**` after the first line isn't representable by the tri-state
      // tree (parseViewFilterPathspec's own rule).
      rules: ["/Plugins", "**"],
    };

    expect(addPathToViewRules(view, [], "Plugins")).toBeNull();
  });

  // The cached view can be stale relative to the live outOfViewPaths (e.g.
  // a view the SDK applied outside the dialog, which repositoryViewSlice's
  // own cache never saw).
  it("falls back to outOfViewPaths when the cached view is stale, instead of silently dropping an exclusion it doesn't know about", () => {
    const view: RepositoryView = {
      kind: "custom",
      name: null,
      rules: ["/Content", "/assets"],
    };

    const rules = addPathToViewRules(
      view,
      ["Content", "assets", "vendor/plugin-repo"],
      "assets"
    );

    // Using the cache as-is would drop "vendor/plugin-repo" entirely, since
    // the cache's own two rules never named it.
    expect(rules).toEqual(["/Content", "/vendor/plugin-repo"]);
  });

  it("still returns null for unrepresentable rules even when they're stale relative to outOfViewPaths", () => {
    const view: RepositoryView = {
      kind: "named",
      name: "LoreViews/art.view",
      rules: ["/Plugins", "**"],
    };

    expect(
      addPathToViewRules(view, ["Plugins", "Content"], "Plugins")
    ).toBeNull();
  });
});

describe("chooseStartingRepositoryView", () => {
  const namedRecord: RepositoryView = {
    kind: "named",
    name: "art.view",
    rules: ["**", "!/Art"],
  };

  it("uses the saved record when its rules match the view file, keeping the name", () => {
    expect(chooseStartingRepositoryView(namedRecord, ["**", "!/Art"], [])).toBe(
      namedRecord
    );
  });

  // The CLI changed the view between sessions.
  it("uses the view file's rules as a custom view when the saved record no longer matches it", () => {
    expect(chooseStartingRepositoryView(namedRecord, ["/Audio"], [])).toEqual({
      kind: "custom",
      name: null,
      rules: ["/Audio"],
    });
  });

  it("matches a view file written with comments, blank lines and spacing against the app's own rules", () => {
    expect(
      chooseStartingRepositoryView(
        namedRecord,
        ["# art team", "**", "", "  !/Art  "],
        []
      )
    ).toBe(namedRecord);
  });

  it("treats no view file as the whole repository, ignoring a record that excludes something", () => {
    expect(chooseStartingRepositoryView(namedRecord, null, [])).toEqual({
      kind: "whole",
      name: null,
      rules: [],
    });
  });

  // Lore reports out-of-view paths only under a view, so the stored null is
  // out of date.
  it("treats a missing view file as unread while paths are out of view on disk", () => {
    expect(chooseStartingRepositoryView(namedRecord, null, ["Audio"])).toBe(
      namedRecord
    );
  });

  it("falls back to the saved record when the view file wasn't read", () => {
    expect(chooseStartingRepositoryView(namedRecord, undefined, [])).toBe(
      namedRecord
    );
  });

  // An unreadable view file reaches here as not read (undefined), never as
  // null, so it can't open as Everything over the record.
  it("uses the saved named record when the view file couldn't be read", () => {
    const unreadable = undefined;
    expect(chooseStartingRepositoryView(namedRecord, unreadable, [])).toBe(
      namedRecord
    );
  });

  it("reconstructs from outOfViewPaths when the view file couldn't be read and there is no record", () => {
    const unreadable = undefined;
    expect(
      chooseStartingRepositoryView(undefined, unreadable, ["Audio"])
    ).toEqual({ kind: "custom", name: null, rules: ["/Audio"] });
  });

  it("falls back to the outOfViewPaths reconstruction with no view file read and no record", () => {
    expect(
      chooseStartingRepositoryView(undefined, undefined, ["Audio"])
    ).toEqual({ kind: "custom", name: null, rules: ["/Audio"] });
    expect(chooseStartingRepositoryView(undefined, undefined, [])).toEqual({
      kind: "whole",
      name: null,
      rules: [],
    });
  });
});
