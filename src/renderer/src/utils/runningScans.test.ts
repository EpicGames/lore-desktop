// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  scansStartedCount,
  startAfterRunningScans,
  trackRunningScan,
} from "./runningScans";

const flush = () => new Promise((r) => setTimeout(r, 0));

const deferred = () => {
  let resolve = () => {};
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe("startAfterRunningScans", () => {
  it("starts at once when nothing is running", async () => {
    let started = 0;
    await startAfterRunningScans("/repo", () => started++);
    expect(started).toBe(1);
  });

  it("waits until every running scan of the repository ends", async () => {
    const endFirst = trackRunningScan("/repo");
    const endSecond = trackRunningScan("/repo");
    let started = 0;
    const run = startAfterRunningScans("/repo", () => started++);

    endFirst();
    await flush();
    expect(started).toBe(0);
    endSecond();
    await run;
    expect(started).toBe(1);
  });

  it("runs two waiters released by the same scan one after another", async () => {
    const endScan = trackRunningScan("/repo");
    const first = deferred();
    const second = deferred();
    const starts: string[] = [];
    const runFirst = startAfterRunningScans("/repo", () => {
      starts.push("first");
      return first.promise;
    });
    const runSecond = startAfterRunningScans("/repo", () => {
      starts.push("second");
      return second.promise;
    });

    endScan();
    await flush();
    expect(starts).toEqual(["first"]);

    first.resolve();
    await runFirst;
    await flush();
    expect(starts).toEqual(["first", "second"]);
    second.resolve();
    await runSecond;
  });

  it("does not wait on another repository's scan", async () => {
    const end = trackRunningScan("/other");
    let started = 0;
    await startAfterRunningScans("/repo", () => started++);
    expect(started).toBe(1);
    end();
  });

  it("releases the slot when the start throws", async () => {
    await expect(
      startAfterRunningScans("/repo", () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    let started = 0;
    await startAfterRunningScans("/repo", () => started++);
    expect(started).toBe(1);
  });
});

describe("scansStartedCount", () => {
  it("counts a scan that already ended", () => {
    const before = scansStartedCount("/counted");
    const end = trackRunningScan("/counted");
    end();
    expect(scansStartedCount("/counted")).toBe(before + 1);
  });
});
