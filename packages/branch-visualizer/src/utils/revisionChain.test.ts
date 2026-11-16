// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { chainFrontier, isOnChain } from "./revisionChain";

const lookupOf = (parents: Record<string, string>) => (id: string) =>
  id in parents ? { parent: [parents[id], ""] } : undefined;

describe("chainFrontier", () => {
  it("returns undefined when the tip itself is not loaded", () => {
    expect(chainFrontier(lookupOf({ a: "fork" }), "b")).toBeUndefined();
  });

  it("returns the tip when its first parent is not loaded", () => {
    expect(chainFrontier(lookupOf({ d: "c" }), "d")).toBe("d");
  });

  it("follows loaded first parents to the deepest connected revision", () => {
    const lookup = lookupOf({ d: "c", c: "b", b: "a", a: "fork" });
    expect(chainFrontier(lookup, "d")).toBe("a");
  });

  it("stops above a hole even when older revisions are loaded below it", () => {
    const lookup = lookupOf({ e: "d", d: "c", b: "a", a: "fork" });
    expect(chainFrontier(lookup, "e")).toBe("d");
  });

  it("stops at a root whose first parent is the zero id", () => {
    const lookup = lookupOf({ b: "a", a: "0".repeat(64) });
    expect(chainFrontier(lookup, "b")).toBe("a");
  });

  it("terminates on a parent cycle", () => {
    const lookup = lookupOf({ b: "a", a: "b" });
    expect(chainFrontier(lookup, "b")).toBe("a");
  });
});

describe("isOnChain", () => {
  it("is true when from and target are the same loaded revision", () => {
    expect(isOnChain(lookupOf({ a: "fork" }), "a", "a")).toBe(true);
  });

  it("is true when the target is reachable through loaded first parents", () => {
    const lookup = lookupOf({ c: "b", b: "a", a: "fork" });
    expect(isOnChain(lookup, "c", "a")).toBe(true);
  });

  it("is false when the target is not loaded even if it is a named parent", () => {
    expect(isOnChain(lookupOf({ c: "b" }), "c", "b")).toBe(false);
  });

  it("is false when from is not loaded", () => {
    expect(isOnChain(lookupOf({ a: "fork" }), "x", "a")).toBe(false);
  });

  it("is false across a hole in the loaded chain", () => {
    const lookup = lookupOf({ d: "c", b: "a", a: "fork" });
    expect(isOnChain(lookup, "d", "a")).toBe(false);
  });

  it("does not follow merge parents", () => {
    const lookup = (id: string) =>
      id === "m"
        ? { parent: ["a", "side"] }
        : id === "a" || id === "side"
          ? { parent: ["fork", ""] }
          : undefined;
    expect(isOnChain(lookup, "m", "side")).toBe(false);
    expect(isOnChain(lookup, "m", "a")).toBe(true);
  });

  it("terminates on a parent cycle", () => {
    const lookup = lookupOf({ b: "a", a: "b", z: "z" });
    expect(isOnChain(lookup, "b", "z")).toBe(false);
  });
});
