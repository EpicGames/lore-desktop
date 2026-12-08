// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { createRepositoryContextStore } from "../repositoryContext";

describe("repository context", () => {
  it("defaults viewScope and sharedStore to unknown", () => {
    const store = createRepositoryContextStore();
    expect(store.get("/repo")).toEqual({
      viewScope: "unknown",
      sharedStore: "unknown",
    });
    expect(store.get()).toEqual({
      viewScope: "unknown",
      sharedStore: "unknown",
    });
  });

  it("stores nothing while no root is loaded", () => {
    const store = createRepositoryContextStore();
    store.update({ fileCount: 5 });
    store.setLoadedRoot("/repo");
    expect(store.get("/repo").fileCount).toBeUndefined();
  });

  it("applies updates to the loaded root only", () => {
    const store = createRepositoryContextStore();
    store.setLoadedRoot("/a");
    store.update({ fileCount: 1, branchCount: 2 });
    store.setLoadedRoot("/b");
    store.update({ fileCount: 9 });
    expect(store.get("/a")).toMatchObject({ fileCount: 1, branchCount: 2 });
    expect(store.get("/b")).toMatchObject({ fileCount: 9 });
    expect(store.get()).toMatchObject({ fileCount: 9 });
    store.setLoadedRoot(undefined);
    store.update({ fileCount: 100 });
    expect(store.get("/b").fileCount).toBe(9);
  });

  it("keeps the previous value of undefined fields", () => {
    const store = createRepositoryContextStore();
    store.setLoadedRoot("/repo");
    store.update({ fileCount: 1, headRevision: 2, branchCount: 3 });
    store.update({ headRevision: 4 });
    expect(store.get("/repo")).toEqual({
      fileCount: 1,
      headRevision: 4,
      branchCount: 3,
      viewScope: "unknown",
      sharedStore: "unknown",
    });
  });

  it("records view scope and shared store per root", () => {
    const store = createRepositoryContextStore();
    store.setViewScope("/a", "partial");
    store.setSharedStore("/a", "yes");
    store.setSharedStore("/b", "no");
    expect(store.get("/a")).toMatchObject({
      viewScope: "partial",
      sharedStore: "yes",
    });
    expect(store.get("/b")).toMatchObject({
      viewScope: "unknown",
      sharedStore: "no",
    });
  });

  it("is safe with prototype-named roots", () => {
    const store = createRepositoryContextStore();
    expect(store.get("__proto__")).toEqual({
      viewScope: "unknown",
      sharedStore: "unknown",
    });
    store.setViewScope("toString", "full");
    expect(store.get("toString").viewScope).toBe("full");
  });

  it("keeps at most 32 roots, evicting the oldest first", () => {
    const store = createRepositoryContextStore();
    for (let i = 0; i < 33; i++) store.setViewScope(`/r${i}`, "full");
    expect(store.get("/r0").viewScope).toBe("unknown");
    expect(store.get("/r1").viewScope).toBe("full");
    expect(store.get("/r32").viewScope).toBe("full");
  });
});
