// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearDescriptionImageCache,
  loadDescriptionImage,
  MAX_CACHED_IMAGE_BYTES,
} from "./descriptionImageCache";

const MiB = 1024 * 1024;
const address = (i: number) =>
  `${String(i).padStart(64, "0")}-${"b".repeat(32)}`;
const REPO_A = "a1".repeat(16);
const REPO_B = "b2".repeat(16);

// Sized without copying: jsdom's Blob would duplicate tens of MiB per test.
class SizedBlob {
  readonly size: number;
  readonly type: string;
  constructor(parts: Uint8Array[], options?: { type?: string }) {
    this.size = parts.reduce((sum, part) => sum + part.byteLength, 0);
    this.type = options?.type ?? "";
  }
}

let getImage: ReturnType<typeof vi.fn>;
let sizes: Record<string, number>;
// The repository main reports having read from: main's loaded one.
let servedRepository: string;

beforeEach(() => {
  clearDescriptionImageCache();
  vi.stubGlobal("Blob", SizedBlob);
  sizes = {};
  servedRepository = REPO_A;
  getImage = vi.fn(async (requested: string) => ({
    ok: true,
    mimeType: "image/png",
    bytes: new Uint8Array(sizes[requested] ?? 8),
    repositoryId: servedRepository,
  }));
  (window as unknown as { api: unknown }).api = {
    getRevisionDescriptionImage: getImage,
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadDescriptionImage", () => {
  it("shares one request between concurrent loads of an address", async () => {
    const [first, second] = await Promise.all([
      loadDescriptionImage(REPO_A, address(1)),
      loadDescriptionImage(REPO_A, address(1)),
    ]);

    expect(first).toBe(second);
    expect(getImage).toHaveBeenCalledTimes(1);
  });

  it("serves a cached image without another request", async () => {
    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(1));

    expect(getImage).toHaveBeenCalledTimes(1);
  });

  it("does not cache a refusal", async () => {
    getImage.mockResolvedValueOnce({ ok: false, reason: "busy" });

    expect(await loadDescriptionImage(REPO_A, address(1))).toBeNull();
    expect(await loadDescriptionImage(REPO_A, address(1))).not.toBeNull();
    expect(getImage).toHaveBeenCalledTimes(2);
  });

  it("evicts the least recently used images once the byte budget is exceeded", async () => {
    const third = Math.floor(MAX_CACHED_IMAGE_BYTES / 3) + MiB;
    sizes[address(1)] = third;
    sizes[address(2)] = third;
    sizes[address(3)] = third;

    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(2));
    await loadDescriptionImage(REPO_A, address(3));
    getImage.mockClear();

    await loadDescriptionImage(REPO_A, address(2));
    await loadDescriptionImage(REPO_A, address(3));
    expect(getImage).not.toHaveBeenCalled();

    await loadDescriptionImage(REPO_A, address(1));
    expect(getImage).toHaveBeenCalledTimes(1);
  });

  it("keeps a recently used image over an older one", async () => {
    const third = Math.floor(MAX_CACHED_IMAGE_BYTES / 3) + MiB;
    sizes[address(1)] = third;
    sizes[address(2)] = third;
    sizes[address(3)] = third;

    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(2));
    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(3));
    getImage.mockClear();

    await loadDescriptionImage(REPO_A, address(1));
    expect(getImage).not.toHaveBeenCalled();
    await loadDescriptionImage(REPO_A, address(2));
    expect(getImage).toHaveBeenCalledTimes(1);
  });

  it("ignores a request that started before the cache was cleared", async () => {
    const half = MAX_CACHED_IMAGE_BYTES / 2;
    const replies: Array<(size: number) => void> = [];
    getImage.mockImplementation(
      () =>
        new Promise((resolve) =>
          replies.push((size) =>
            resolve({
              ok: true,
              mimeType: "image/png",
              bytes: new Uint8Array(size),
              repositoryId: REPO_A,
            })
          )
        )
    );

    const stale = loadDescriptionImage(REPO_A, address(1));
    clearDescriptionImageCache();
    const fresh = loadDescriptionImage(REPO_A, address(1));
    expect(getImage).toHaveBeenCalledTimes(2);

    replies[0](half);
    await stale;

    // The fresh request is still the in-flight one for this address.
    expect(loadDescriptionImage(REPO_A, address(1))).toBe(fresh);
    expect(getImage).toHaveBeenCalledTimes(2);

    replies[1](half);
    const freshBlob = await fresh;
    expect(await loadDescriptionImage(REPO_A, address(1))).toBe(freshBlob);

    // Exact accounting: fresh (half) + another half fills the budget exactly,
    // so nothing is evicted. A stale insert would have overcounted.
    getImage.mockImplementation(async () => ({
      ok: true,
      mimeType: "image/png",
      bytes: new Uint8Array(half),
      repositoryId: REPO_A,
    }));
    await loadDescriptionImage(REPO_A, address(2));
    getImage.mockClear();
    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(2));
    expect(getImage).not.toHaveBeenCalled();
  });

  it("returns an image larger than the budget without caching it", async () => {
    sizes[address(1)] = MAX_CACHED_IMAGE_BYTES + 1;

    const blob = await loadDescriptionImage(REPO_A, address(1));
    expect(blob?.size).toBe(MAX_CACHED_IMAGE_BYTES + 1);

    await loadDescriptionImage(REPO_A, address(1));
    expect(getImage).toHaveBeenCalledTimes(2);
  });
});

describe("loadDescriptionImage — repository scope", () => {
  it("does not serve repository A's image to repository B", async () => {
    const fromA = await loadDescriptionImage(REPO_A, address(1));

    servedRepository = REPO_B;
    const fromB = await loadDescriptionImage(REPO_B, address(1));

    expect(getImage).toHaveBeenCalledTimes(2);
    expect(fromB).not.toBe(fromA);
  });

  it("discards a result read from a different repository than requested", async () => {
    // Main switched to B while A's request was in flight.
    servedRepository = REPO_B;

    expect(await loadDescriptionImage(REPO_A, address(1))).toBeNull();

    servedRepository = REPO_A;
    expect(await loadDescriptionImage(REPO_A, address(1))).not.toBeNull();
    expect(getImage).toHaveBeenCalledTimes(2);
  });

  it("matches repository ids case-insensitively", async () => {
    servedRepository = REPO_A.toUpperCase();

    await loadDescriptionImage(REPO_A, address(1));
    await loadDescriptionImage(REPO_A, address(1));

    expect(getImage).toHaveBeenCalledTimes(1);
  });

  it("clears the cache when the loaded repository changes", async () => {
    await loadDescriptionImage(REPO_A, address(1));

    servedRepository = REPO_B;
    await loadDescriptionImage(REPO_B, address(2));

    servedRepository = REPO_A;
    await loadDescriptionImage(REPO_A, address(1));

    expect(getImage).toHaveBeenCalledTimes(3);
  });

  it("does not let an in-flight request for A fill the cache after a switch to B", async () => {
    let replyForA!: () => void;
    getImage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          replyForA = () =>
            resolve({
              ok: true,
              mimeType: "image/png",
              bytes: new Uint8Array(8),
              repositoryId: REPO_A,
            });
        })
    );

    const forA = loadDescriptionImage(REPO_A, address(1));
    servedRepository = REPO_B;
    await loadDescriptionImage(REPO_B, address(2));
    replyForA();
    await forA;

    servedRepository = REPO_A;
    getImage.mockClear();
    await loadDescriptionImage(REPO_A, address(1));
    expect(getImage).toHaveBeenCalledTimes(1);
  });
});
