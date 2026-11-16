// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { createIsPathExcluded } from "./createIsPathExcluded";

describe("createIsPathExcluded", () => {
  it("matches an exact path", () => {
    expect(createIsPathExcluded(["dist"])("dist")).toBe(true);
  });

  it("inherits down to descendants of an ignored dir", () => {
    const isIgnored = createIsPathExcluded(["node_modules"]);

    expect(isIgnored("node_modules/react/index.js")).toBe(true);
    expect(isIgnored("src/index.ts")).toBe(false);
  });

  it("does not match on a partial segment prefix", () => {
    expect(createIsPathExcluded(["dist"])("distributed/foo.ts")).toBe(false);
  });

  it("returns false for an empty ignore list", () => {
    expect(createIsPathExcluded([])("anything/at/all")).toBe(false);
  });

  it("does not treat Object.prototype keys as ignored", () => {
    const isIgnored = createIsPathExcluded(["dist"]);

    expect(isIgnored("toString")).toBe(false);
    expect(isIgnored("constructor/index.ts")).toBe(false);
  });

  it("matches a nested ignored dir", () => {
    const isIgnored = createIsPathExcluded(["src/generated"]);

    expect(isIgnored("src/generated/deep/a.ts")).toBe(true);
    expect(isIgnored("src/generated")).toBe(true);
    expect(isIgnored("src")).toBe(false);
  });
});
