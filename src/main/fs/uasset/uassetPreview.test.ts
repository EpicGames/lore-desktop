// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { EventEmitter } from "node:events";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  readUassetPreview,
  shutdownUassetPreviewWorker,
  uassetPreviewGeneration,
} from "./uassetPreview";

import type { UassetPreviewRequest } from "./uassetPreview";

class FakeWorker extends EventEmitter {
  postMessage = vi.fn();
  terminate = vi.fn(async () => {
    this.emit("exit", 1);
    return 1;
  });
}

const { workers } = vi.hoisted(() => ({ workers: [] as FakeWorker[] }));

vi.mock("worker_threads", () => ({
  Worker: vi.fn(function () {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  }),
}));

const lastRequest = (worker: FakeWorker): UassetPreviewRequest =>
  worker.postMessage.mock.calls.at(-1)![0];

const read = (fullPath: string) =>
  readUassetPreview(fullPath, uassetPreviewGeneration());

const preview = {
  metadata: [{ key: "AssetClass", value: "Mesh" }],
  thumbnail: null,
};

afterEach(() => {
  shutdownUassetPreviewWorker();
  workers.length = 0;
});

describe("readUassetPreview", () => {
  it("routes each response to its own request on one shared worker", async () => {
    const first = read("/repo/a.uasset");
    const second = read("/repo/b.uasset");
    expect(workers).toHaveLength(1);

    const [worker] = workers;
    const [requestA, requestB] = worker.postMessage.mock.calls.map(
      ([request]) => request as UassetPreviewRequest
    );
    expect(requestA.fullPath).toBe("/repo/a.uasset");
    expect(requestB.fullPath).toBe("/repo/b.uasset");

    worker.emit("message", { id: requestB.id, preview: null });
    worker.emit("message", { id: requestA.id, preview });

    await expect(first).resolves.toEqual(preview);
    await expect(second).resolves.toBeNull();
  });

  it("resolves in-flight requests with null when the worker crashes, then respawns", async () => {
    const pending = read("/repo/a.uasset");
    workers[0].emit("error", new Error("boom"));
    await expect(pending).resolves.toBeNull();

    const next = read("/repo/b.uasset");
    expect(workers).toHaveLength(2);
    workers[1].emit("message", { id: lastRequest(workers[1]).id, preview });
    await expect(next).resolves.toEqual(preview);
  });

  it("resolves in-flight requests with null on shutdown", async () => {
    const pending = read("/repo/a.uasset");
    shutdownUassetPreviewWorker();

    await expect(pending).resolves.toBeNull();
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it("drops a read started before shutdown, even after reinitialization", async () => {
    const staleGeneration = uassetPreviewGeneration();
    shutdownUassetPreviewWorker();

    await expect(
      readUassetPreview("/repo/a.uasset", staleGeneration)
    ).resolves.toBeNull();
    expect(workers).toHaveLength(0);

    const fresh = read("/repo/b.uasset");
    expect(workers).toHaveLength(1);
    await expect(
      readUassetPreview("/repo/a.uasset", staleGeneration)
    ).resolves.toBeNull();
    expect(workers[0].postMessage).toHaveBeenCalledTimes(1);

    workers[0].emit("message", { id: lastRequest(workers[0]).id, preview });
    await expect(fresh).resolves.toEqual(preview);
  });
});
