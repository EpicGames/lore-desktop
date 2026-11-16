// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { AccessParseError, parseAccess, parsePluginKey } from "../access";

describe("parseAccess", () => {
  it("splits grants into per-verb exact keys and wildcard prefixes", () => {
    const parsed = parseAccess([
      "data:repository.path",
      "events:repository.*",
      "call:plugin:other/doThing",
    ]);
    expect(parsed.data.exact["repository.path"]).toBe(true);
    expect(parsed.events.wildcards).toEqual(["repository."]);
    expect(parsed.call.exact["plugin:other/doThing"]).toBe(true);
  });

  it("throws AccessParseError when the verb prefix is missing", () => {
    expect(() => parseAccess(["repository.path"])).toThrow(AccessParseError);
    try {
      parseAccess(["repository.path"]);
      expect.fail("should have thrown");
    } catch (err) {
      const e = err as AccessParseError;
      expect(e.entry).toBe("repository.path");
      expect(e.reason).toContain("missing verb prefix");
    }
  });

  it("throws AccessParseError on a foreign _-prefixed key", () => {
    expect(() => parseAccess(["events:plugin:other/_secret"])).toThrow(
      AccessParseError
    );
    expect(() => parseAccess(["events:plugin:other/_secret"])).toThrow(
      /cannot grant access to private key/
    );
  });

  // Exact plugin keys used to be checked for _-privacy only, so a grant that
  // parsePluginKey cannot resolve loaded fine and then matched nothing at
  // runtime. The failure now happens where the manifest is read.
  describe("exact plugin-scoped grants", () => {
    it.each([
      ["call:plugin:other", "no /command segment"],
      ["events:plugin:", "bare plugin prefix"],
      ["data:plugin:@scope", "bare scoped prefix"],
      ["call:plugin:other/", "empty local key"],
      ["events:plugin:@scope/name/", "empty local key on a scoped id"],
    ])("rejects %s (%s)", (entry) => {
      expect(() => parseAccess([entry])).toThrow(AccessParseError);
      expect(() => parseAccess([entry])).toThrow(
        /plugin-scoped grant requires a complete plugin:<id>\/<key>/
      );
    });

    it("accepts an exact unscoped grant", () => {
      const parsed = parseAccess(["call:plugin:other/doThing"]);
      expect(parsed.call.exact["plugin:other/doThing"]).toBe(true);
    });

    it("accepts an exact scoped grant", () => {
      const parsed = parseAccess(["call:plugin:@lore/be/cmd"]);
      expect(parsed.call.exact["plugin:@lore/be/cmd"]).toBe(true);
    });

    // Regression guard: a wildcard's local key is legitimately empty, so the
    // new exact-key check must not reach it.
    it("still accepts whole-suffix wildcards", () => {
      expect(() => parseAccess(["call:plugin:other/*"])).not.toThrow();
      expect(() => parseAccess(["events:plugin:@scope/name/*"])).not.toThrow();
    });
  });
});

describe("parsePluginKey", () => {
  it("spans a scoped id to the second slash", () => {
    expect(parsePluginKey("plugin:@lore/be/cmd")).toEqual({
      id: "@lore/be",
      localKey: "cmd",
    });
  });
});
