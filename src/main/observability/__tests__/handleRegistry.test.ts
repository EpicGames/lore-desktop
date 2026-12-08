// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { createHandleRegistry } from "../handleRegistry";

function handle(
  handleId: number,
  repositoryRoot: string,
  kind: "store" | "tree" = "store"
) {
  return {
    handleId,
    kind,
    repositoryRoot,
    command: kind === "store" ? "storageOpen" : "revisionTreeLoad",
    lane: "in-process" as const,
    openedAt: 100,
  };
}

describe("handleRegistry", () => {
  it("lists the handles of one repository", () => {
    const r = createHandleRegistry();
    r.add(handle(1, "/repo/a"));
    r.add(handle(2, "/repo/a", "tree"));
    r.add(handle(3, "/repo/b"));

    expect(r.list("/repo/a").map((h) => h.handleId)).toEqual([1, 2]);
    expect(r.list("/repo/b").map((h) => h.handleId)).toEqual([3]);
    expect(r.list("/repo/c")).toEqual([]);
  });

  it("removes a handle by id and ignores unknown ids", () => {
    const r = createHandleRegistry();
    r.add(handle(1, "/repo/a"));
    r.add(handle(2, "/repo/a"));
    r.remove(1);
    r.remove(99);

    expect(r.list("/repo/a").map((h) => h.handleId)).toEqual([2]);
  });

  it("clears every handle of one repository only", () => {
    const r = createHandleRegistry();
    r.add(handle(1, "/repo/a"));
    r.add(handle(2, "/repo/a"));
    r.add(handle(3, "/repo/b"));
    r.clearRepository("/repo/a");

    expect(r.list("/repo/a")).toEqual([]);
    expect(r.list("/repo/b")).toHaveLength(1);
  });

  it("stores a remote-only handle but never lists it", () => {
    const r = createHandleRegistry();
    r.add(handle(1, ""));

    expect(r.list("")).toEqual([]);
    r.clearRepository("");
    r.add(handle(1, "/repo/a"));
    expect(r.list("/repo/a")).toHaveLength(1);
  });

  it("is safe with prototype-like repository roots", () => {
    const r = createHandleRegistry();
    r.add(handle(1, "__proto__"));
    r.add(handle(2, "toString"));

    expect(r.list("__proto__")).toHaveLength(1);
    expect(r.list("toString")).toHaveLength(1);
    expect(r.list("constructor")).toEqual([]);
  });
});

describe("handleRegistry cap", () => {
  it("ignores handles beyond 10,000 and counts them", () => {
    const r = createHandleRegistry();
    for (let i = 1; i <= 10_001; i++) r.add(handle(i, "/repo/a"));

    expect(r.droppedCount()).toBe(1);
    expect(r.list("/repo/a")).toHaveLength(10_000);
    expect(r.list("/repo/a").some((h) => h.handleId === 10_001)).toBe(false);
  });

  it("replaces an existing handle at the cap without counting a drop", () => {
    const r = createHandleRegistry();
    for (let i = 1; i <= 10_000; i++) r.add(handle(i, "/repo/a"));
    r.add(handle(1, "/repo/b", "tree"));

    expect(r.droppedCount()).toBe(0);
    expect(r.list("/repo/b").map((h) => h.kind)).toEqual(["tree"]);
    expect(r.list("/repo/a")).toHaveLength(9_999);
  });

  it("frees room when handles are removed or cleared", () => {
    const r = createHandleRegistry();
    for (let i = 1; i <= 10_000; i++) r.add(handle(i, "/repo/a"));
    r.remove(1);
    r.remove(1);
    r.add(handle(20_001, "/repo/a"));
    r.add(handle(20_002, "/repo/a"));
    expect(r.droppedCount()).toBe(1);

    r.clearRepository("/repo/a");
    r.add(handle(30_001, "/repo/b"));
    expect(r.list("/repo/b")).toHaveLength(1);
    expect(r.droppedCount()).toBe(1);
  });
});
