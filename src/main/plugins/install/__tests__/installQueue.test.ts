// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as InstallQueue from "../installQueue";

const MAX_PENDING = 8;

type Deferred = {
  promise: Promise<string>;
  resolve: (value: string) => void;
  reject: (reason: Error) => void;
};

function deferred(): Deferred {
  let resolve!: Deferred["resolve"];
  let reject!: Deferred["reject"];
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Lets any already-settled promise reactions run.
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

// The queue is module state with no way back to open once closed, so each test
// gets its own instance of the module.
let queue: typeof InstallQueue;

beforeEach(async () => {
  vi.resetModules();
  queue = await import("../installQueue");
});

describe("installQueue", () => {
  it("starts the second run only after the first settles", async () => {
    const first = deferred();
    const second = deferred();
    const firstRun = vi.fn(() => first.promise);
    const secondRun = vi.fn(() => second.promise);

    const firstResult = queue.enqueue(firstRun);
    const secondResult = queue.enqueue(secondRun);
    await flush();

    expect(firstRun).toHaveBeenCalledTimes(1);
    expect(secondRun).not.toHaveBeenCalled();

    first.resolve("first");
    await expect(firstResult).resolves.toBe("first");
    await flush();

    expect(secondRun).toHaveBeenCalledTimes(1);
    second.resolve("second");
    await expect(secondResult).resolves.toBe("second");
  });

  it("runs the next entry after a rejection, and each caller gets its own outcome", async () => {
    const first = deferred();
    const second = deferred();
    const secondRun = vi.fn(() => second.promise);

    const firstResult = queue.enqueue(() => first.promise);
    const secondResult = queue.enqueue(secondRun);
    await flush();
    expect(secondRun).not.toHaveBeenCalled();

    first.reject(new Error("first exploded"));
    await expect(firstResult).rejects.toThrow("first exploded");
    await flush();

    expect(secondRun).toHaveBeenCalledTimes(1);
    second.resolve("second");
    await expect(secondResult).resolves.toBe("second");
  });

  it("throws synchronously past the depth bound without running the entry", async () => {
    const gates = Array.from({ length: MAX_PENDING }, deferred);
    const results = gates.map((gate) => queue.enqueue(() => gate.promise));
    const overflow = vi.fn(() => Promise.resolve("overflow"));

    expect(() => queue.enqueue(overflow)).toThrow(
      "Too many pending plugin operations"
    );
    expect(overflow).not.toHaveBeenCalled();

    for (const gate of gates) gate.resolve("done");
    await Promise.all(results);
  });

  it("frees the slot a settled entry held, so a later one is accepted", async () => {
    const gates = Array.from({ length: MAX_PENDING }, deferred);
    const results = gates.map((gate) => queue.enqueue(() => gate.promise));
    expect(() => queue.enqueue(() => Promise.resolve("refused"))).toThrow(
      "Too many pending plugin operations"
    );

    gates[0].resolve("done");
    await expect(results[0]).resolves.toBe("done");

    const ninth = queue.enqueue(() => Promise.resolve("ninth"));

    for (const gate of gates.slice(1)) gate.resolve("done");
    await Promise.all(results);
    await expect(ninth).resolves.toBe("ninth");
  });
});

describe("installQueue shutdown", () => {
  it("lets the in-flight entry settle and refuses the one behind it", async () => {
    const parked = deferred();
    const queuedRun = vi.fn(() => Promise.resolve("queued"));

    const parkedResult = queue.enqueue(() => parked.promise);
    const queuedResult = queue.enqueue(queuedRun);
    await flush();

    queue.close();
    parked.resolve("parked");

    await expect(parkedResult).resolves.toBe("parked");
    await expect(queuedResult).rejects.toThrow(
      "Plugin operations are shutting down"
    );
    expect(queuedRun).not.toHaveBeenCalled();
  });

  it("refuses the queued entry when the in-flight one rejects after close", async () => {
    const parked = deferred();
    const queuedRun = vi.fn(() => Promise.resolve("queued"));

    const parkedResult = queue.enqueue(() => parked.promise);
    const queuedResult = queue.enqueue(queuedRun);
    await flush();

    queue.close();
    parked.reject(new Error("parked exploded"));

    await expect(parkedResult).rejects.toThrow("parked exploded");
    await expect(queuedResult).rejects.toThrow(
      "Plugin operations are shutting down"
    );
    expect(queuedRun).not.toHaveBeenCalled();
  });

  it("drains only once the in-flight entry settles", async () => {
    const parked = deferred();
    const parkedResult = queue.enqueue(() => parked.promise);
    await flush();

    queue.close();
    let drained = false;
    const draining = queue.drain().then(() => {
      drained = true;
    });
    await flush();
    expect(drained).toBe(false);

    parked.resolve("parked");
    await parkedResult;
    await draining;

    expect(drained).toBe(true);
  });

  it("throws synchronously once closed, without running the entry", () => {
    queue.close();
    const run = vi.fn(() => Promise.resolve("never"));

    expect(() => queue.enqueue(run)).toThrow(
      "Plugin operations are shutting down"
    );
    expect(run).not.toHaveBeenCalled();
  });
});
