// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  findUnsafeViewFilterLine,
  isSafeViewFilterPath,
  parseViewFilterPathspec,
  serializeViewFilterSelections,
} from "./viewFilterPathspec";
import { EMPTY_SELECTIONS, setCheckState } from "./viewFilterSelection";

describe("serializeViewFilterSelections", () => {
  it("serializes the untouched 'Everything' selection to an empty file", () => {
    expect(serializeViewFilterSelections(EMPTY_SELECTIONS)).toBe("");
  });

  it("serializes a single top-level exclude", () => {
    const selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    expect(serializeViewFilterSelections(selections)).toBe("/Engine");
  });

  it("orders a narrower re-inclusion after the broader exclude it overrides", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    selections = setCheckState(selections, "Engine/Source", true);
    expect(serializeViewFilterSelections(selections)).toBe(
      "/Engine\n!/Engine/Source"
    );
  });

  it("orders ancestors before descendants regardless of the order they were set in", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Engine/Source", true);
    selections = setCheckState(selections, "Engine", false);
    // setCheckState clears descendant overrides; re-apply as a second click would.
    selections = setCheckState(selections, "Engine/Source", true);
    expect(serializeViewFilterSelections(selections)).toBe(
      "/Engine\n!/Engine/Source"
    );
  });

  it("serializes the GameFeatures/WeaponsCore scenario from the clone-dialog mockup", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    selections = setCheckState(
      selections,
      "Plugins/GameFeatures/WeaponsCore",
      true
    );
    expect(serializeViewFilterSelections(selections)).toBe(
      "/Plugins\n!/Plugins/GameFeatures/WeaponsCore"
    );
  });

  it("serializes a 'Choose folders' selection starting from nothing checked", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "", false);
    selections = setCheckState(selections, "Content", true);
    selections = setCheckState(selections, "Source/Core", true);
    expect(serializeViewFilterSelections(selections)).toBe(
      "**\n!/Content\n!/Source/Core"
    );
  });

  it("treats an explicit root 'true' as a no-op, matching the implicit default", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "", true);
    selections = setCheckState(selections, "Engine", false);
    expect(serializeViewFilterSelections(selections)).toBe("/Engine");
  });

  it("sorts same-depth paths alphabetically for a stable, reviewable diff", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "Source", false);
    selections = setCheckState(selections, "Engine", false);
    expect(serializeViewFilterSelections(selections)).toBe("/Engine\n/Source");
  });

  it("groups a nested override right after its own parent, not after every other top-level entry", () => {
    let selections = setCheckState(EMPTY_SELECTIONS, "", false);
    for (const name of [
      "Config",
      "Content",
      "LoreViews",
      "Plugins",
      "Source",
      "ThirdParty",
    ]) {
      selections = setCheckState(selections, name, true);
    }
    selections = setCheckState(selections, "Content/Characters", false);
    expect(serializeViewFilterSelections(selections)).toBe(
      "**\n!/Config\n!/Content\n/Content/Characters\n!/LoreViews\n!/Plugins\n!/Source\n!/ThirdParty"
    );
  });

  it("refuses a path segment with a reserved pattern character", () => {
    const selections = setCheckState(
      EMPTY_SELECTIONS,
      "Plugins/Weapons*Core",
      false
    );
    expect(() => serializeViewFilterSelections(selections)).toThrow(
      /reserved pattern character/
    );
  });

  it("refuses a path segment starting with '#' or a space", () => {
    const hash = setCheckState(EMPTY_SELECTIONS, "#notes", false);
    expect(() => serializeViewFilterSelections(hash)).toThrow();

    const space = setCheckState(EMPTY_SELECTIONS, " leading-space", false);
    expect(() => serializeViewFilterSelections(space)).toThrow();
  });
});

describe("isSafeViewFilterPath", () => {
  it("accepts an ordinary nested path", () => {
    expect(isSafeViewFilterPath("Plugins/GameFeatures/WeaponsCore")).toBe(true);
  });

  it("rejects a segment with a reserved pattern character", () => {
    expect(isSafeViewFilterPath("Plugins/Weapons*Core")).toBe(false);
  });

  it("rejects a segment starting with '#' or a space", () => {
    expect(isSafeViewFilterPath("#notes")).toBe(false);
    expect(isSafeViewFilterPath(" leading-space")).toBe(false);
  });
});

describe("parseViewFilterPathspec", () => {
  it("round-trips a plain top-level exclude", () => {
    const written = setCheckState(EMPTY_SELECTIONS, "Engine", false);
    const text = serializeViewFilterSelections(written);
    expect(parseViewFilterPathspec(text)).toEqual({
      selections: written,
      ruleCount: 1,
    });
  });

  it("round-trips the nested-reinclusion shape from the clone-dialog mockup", () => {
    let written = setCheckState(EMPTY_SELECTIONS, "Plugins", false);
    written = setCheckState(written, "Plugins/GameFeatures/WeaponsCore", true);
    const text = serializeViewFilterSelections(written);
    expect(parseViewFilterPathspec(text)).toEqual({
      selections: written,
      ruleCount: 2,
    });
  });

  it("round-trips a 'Choose folders' selection starting from a root '**' exclude", () => {
    let written = setCheckState(EMPTY_SELECTIONS, "", false);
    written = setCheckState(written, "Content", true);
    written = setCheckState(written, "Source/Core", true);
    const text = serializeViewFilterSelections(written);
    expect(parseViewFilterPathspec(text)).toEqual({
      selections: written,
      ruleCount: 3,
    });
  });

  it("round-trips the untouched 'Everything' view (empty text)", () => {
    expect(parseViewFilterPathspec("")).toEqual({
      selections: EMPTY_SELECTIONS,
      ruleCount: 0,
    });
  });

  it("ignores blank lines and '#' comments without counting them as rules", () => {
    const result = parseViewFilterPathspec(
      "# a comment\n\n/Engine\n\n!/Engine/Source\n"
    );
    expect(result.ruleCount).toBe(2);
    expect(result.selections).toEqual(
      setCheckState(
        setCheckState(EMPTY_SELECTIONS, "Engine", false),
        "Engine/Source",
        true
      )
    );
  });

  it("marks a name-only re-inclusion (no leading slash) as unrepresentable, not unsafe", () => {
    const result = parseViewFilterPathspec("/Content\n!Content/Characters");
    expect(result.selections).toBeUndefined();
    expect(result.ruleCount).toBe(2);
    expect(result.unsafeLine).toBeUndefined();
  });

  it("marks a '**' that isn't the first line as unrepresentable, not unsafe", () => {
    const result = parseViewFilterPathspec("/Engine\n**");
    expect(result.selections).toBeUndefined();
    expect(result.ruleCount).toBe(2);
    expect(result.unsafeLine).toBeUndefined();
  });

  // Accepted and applies with no error — Lore's handling of this is
  // unverified (RESERVED_PATTERN_CHARS), unlike the two cases above.
  it("marks a line using a reserved pattern character as unrepresentable and unsafe", () => {
    const result = parseViewFilterPathspec("/Plugins/Weapons*Core");
    expect(result.selections).toBeUndefined();
    expect(result.ruleCount).toBe(1);
    expect(result.unsafeLine).toBe("/Plugins/Weapons*Core");
  });

  it("reports the unsafe line even when it isn't the first one", () => {
    const result = parseViewFilterPathspec("/Engine\n/Tools/*");
    expect(result.selections).toBeUndefined();
    expect(result.ruleCount).toBe(2);
    expect(result.unsafeLine).toBe("/Tools/*");
  });

  // An earlier line failing for an unrelated reason must not stop the scan
  // before it reaches a later unsafe one.
  it("still finds an unsafe line after an earlier, merely-unrepresentable one", () => {
    const result = parseViewFilterPathspec("!Content/Characters\n/Tools/*");
    expect(result.selections).toBeUndefined();
    expect(result.unsafeLine).toBe("/Tools/*");
  });

  it("still finds an unsafe line after an earlier mid-stream '**'", () => {
    const result = parseViewFilterPathspec("/Engine\n**\n/Tools/*");
    expect(result.selections).toBeUndefined();
    expect(result.unsafeLine).toBe("/Tools/*");
  });

  // A name-only re-inclusion (no leading slash) is an accepted custom rule
  // too (above), so its path needs the same reserved-character check as
  // the root-anchored shapes, not just a pass-through.
  it("flags a reserved character in a name-only re-inclusion's path", () => {
    const result = parseViewFilterPathspec("!Content/*");
    expect(result.selections).toBeUndefined();
    expect(result.unsafeLine).toBe("!Content/*");
  });

  it("still allows a safe name-only re-inclusion alongside an unsafe one", () => {
    const result = parseViewFilterPathspec("!Content/Characters\n!Tools/*");
    expect(result.selections).toBeUndefined();
    expect(result.unsafeLine).toBe("!Tools/*");
  });

  it("still reports ruleCount for a file the tree can't represent, for the 'Custom view: n rules' label", () => {
    const result = parseViewFilterPathspec("!Content\n/Source\n/ThirdParty");
    expect(result.selections).toBeUndefined();
    expect(result.ruleCount).toBe(3);
  });
});

// The clone dialog's "Load file..." and named-view selection call this
// directly with splitViewFileContent's output, which only drops blank
// lines and leaves `#` comments in — unlike parseViewFilterPathspec's own
// tokenizer, which filters both before this ever runs.
describe("findUnsafeViewFilterLine", () => {
  it("does not flag a '#' comment line containing a reserved character", () => {
    expect(
      findUnsafeViewFilterLine(["# excludes Tools/*", "/Engine"])
    ).toBeUndefined();
  });

  it("does not flag a blank line", () => {
    expect(findUnsafeViewFilterLine(["", "/Engine"])).toBeUndefined();
  });

  it("still flags an unsafe line alongside comments and blank lines", () => {
    expect(findUnsafeViewFilterLine(["# notes", "", "/Tools/*"])).toBe(
      "/Tools/*"
    );
  });
});
