// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { awaitPendingSave, setPendingSave } from "./pendingSaveRegistry";

describe("pendingSaveRegistry", () => {
  it("resolves immediately when no save is pending", async () => {
    await expect(awaitPendingSave("no-such-file")).resolves.toBeUndefined();
  });

  it("awaits a pending save before resolving", async () => {
    const order: string[] = [];
    let resolveSave!: () => void;
    const savePromise = new Promise<void>((r) => {
      resolveSave = r;
    });

    setPendingSave("file.txt", savePromise);

    const awaiter = awaitPendingSave("file.txt").then(() => {
      order.push("awaiter");
    });

    // The awaiter should not have resolved yet
    await Promise.resolve();
    expect(order).toEqual([]);

    // Complete the save
    resolveSave();
    await awaiter;
    expect(order).toEqual(["awaiter"]);
  });

  it("auto-cleans after the save settles", async () => {
    let resolveSave!: () => void;
    const savePromise = new Promise<void>((r) => {
      resolveSave = r;
    });

    setPendingSave("clean.txt", savePromise);
    resolveSave();
    await savePromise;

    // After settling, a subsequent await should resolve immediately
    // (not hang on the old promise)
    await expect(awaitPendingSave("clean.txt")).resolves.toBeUndefined();
  });

  it("supersedes an earlier save with a newer one", async () => {
    let resolveFirst!: () => void;
    const first = new Promise<void>((r) => {
      resolveFirst = r;
    });

    let resolveSecond!: () => void;
    const second = new Promise<void>((r) => {
      resolveSecond = r;
    });

    setPendingSave("race.txt", first);
    setPendingSave("race.txt", second);

    // awaitPendingSave should return the second (latest) promise
    const order: string[] = [];

    const awaiter = awaitPendingSave("race.txt").then(() => {
      order.push("done");
    });

    // Resolving the first should NOT resolve the awaiter
    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual([]);

    // Resolving the second should resolve the awaiter
    resolveSecond();
    await awaiter;
    expect(order).toEqual(["done"]);
  });

  it("handles a rejected save gracefully", async () => {
    const savePromise = Promise.reject(new Error("disk full"));

    setPendingSave("fail.txt", savePromise);

    // awaitPendingSave should still resolve (the error was in the save,
    // not in the await mechanism — setPendingSave uses .finally())
    await expect(awaitPendingSave("fail.txt")).resolves.toBeUndefined();
  });
});
