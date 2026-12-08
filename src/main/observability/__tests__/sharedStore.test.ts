// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it, vi } from "vitest";

import { createSharedStoreLookup } from "../sharedStore";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const ROOT = path.resolve("/work/repo");
const STORE = path.resolve("/stores/one");

function listEvents(instancePaths: string[], status = 0): LoreEvent[] {
  return [
    {
      tag: LoreEventTag.SHARED_STORE_LIST,
      data: {
        stores: [
          {
            remoteUrl: "lores://example/other",
            storePath: path.resolve("/stores/zero"),
            instancePaths: [path.resolve("/elsewhere")],
            instanceIds: [],
          },
          {
            remoteUrl: "lores://example/repo",
            storePath: STORE,
            instancePaths,
            instanceIds: [],
          },
        ],
      },
    },
    { tag: LoreEventTag.COMPLETE, data: { status } },
  ] as unknown as LoreEvent[];
}

function fakeSdk(events: () => LoreEvent[] | Promise<LoreEvent[]>) {
  return {
    sharedStoreList: vi.fn(
      (_globals: object, _args: { includeInstances?: boolean }) => ({
        async *asyncIter() {
          yield* await events();
        },
      })
    ),
  };
}

describe("shared store", () => {
  it("makes one SDK call per (root, loadId), even concurrently", async () => {
    const sdk = fakeSdk(() => listEvents([ROOT]));
    const lookup = createSharedStoreLookup({ sdk, log: { warn: vi.fn() } });
    const first = lookup.refresh(ROOT, "load-1");
    const second = lookup.refresh(ROOT, "load-1");
    expect(second).toBe(first);
    await Promise.all([first, second]);
    await lookup.refresh(ROOT, "load-1");
    expect(sdk.sharedStoreList).toHaveBeenCalledTimes(1);

    await lookup.refresh(ROOT, "load-2");
    expect(sdk.sharedStoreList).toHaveBeenCalledTimes(2);
  });

  it("passes includeInstances and the correlation id", async () => {
    const sdk = fakeSdk(() => listEvents([]));
    const lookup = createSharedStoreLookup({
      sdk,
      correlationId: () => "corr-1",
    });
    await lookup.refresh(ROOT, "load-1");
    expect(sdk.sharedStoreList).toHaveBeenCalledWith(
      { correlationId: "corr-1" },
      { includeInstances: true }
    );
  });

  it("reports yes and the store path when an instance matches the root", async () => {
    const sdk = fakeSdk(() => listEvents([path.join(ROOT, "sub", "..")]));
    const lookup = createSharedStoreLookup({ sdk });
    await lookup.refresh(ROOT, "load-1");
    expect(lookup.useOf(ROOT)).toBe("yes");
    expect(lookup.storePathOf(ROOT)).toBe(STORE);
  });

  it("reports no when no instance matches the root", async () => {
    const sdk = fakeSdk(() => listEvents([path.resolve("/work/other")]));
    const lookup = createSharedStoreLookup({ sdk });
    await lookup.refresh(ROOT, "load-1");
    expect(lookup.useOf(ROOT)).toBe("no");
    expect(lookup.storePathOf(ROOT)).toBeUndefined();
  });

  it("reports unknown before a refresh and for no root", () => {
    const lookup = createSharedStoreLookup({ sdk: fakeSdk(() => []) });
    expect(lookup.useOf(ROOT)).toBe("unknown");
    expect(lookup.useOf()).toBe("unknown");
    expect(lookup.storePathOf()).toBeUndefined();
  });

  it("gives unknown without rejecting when the SDK throws", async () => {
    const log = { warn: vi.fn() };
    const sdk = {
      sharedStoreList: vi.fn(() => {
        throw new Error(`cannot open ${ROOT}`);
      }),
    };
    const lookup = createSharedStoreLookup({ sdk, log });
    await expect(lookup.refresh(ROOT, "load-1")).resolves.toBeUndefined();
    expect(lookup.useOf(ROOT)).toBe("unknown");
    await lookup.refresh(ROOT, "load-2");
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("work");
  });

  it("gives unknown when the stream throws mid-iteration", async () => {
    const sdk = fakeSdk(() => Promise.reject(new Error("stream broke")));
    const lookup = createSharedStoreLookup({ sdk, log: { warn: vi.fn() } });
    await expect(lookup.refresh(ROOT, "load-1")).resolves.toBeUndefined();
    expect(lookup.useOf(ROOT)).toBe("unknown");
  });

  it("gives unknown on a non-zero COMPLETE status", async () => {
    const log = { warn: vi.fn() };
    const sdk = fakeSdk(() => listEvents([ROOT], 3));
    const lookup = createSharedStoreLookup({ sdk, log });
    await expect(lookup.refresh(ROOT, "load-1")).resolves.toBeUndefined();
    expect(lookup.useOf(ROOT)).toBe("unknown");
    expect(lookup.storePathOf(ROOT)).toBeUndefined();
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it("matches case-insensitively on Windows only", async () => {
    const original = process.platform;
    const upper = ROOT.toUpperCase();
    try {
      Object.defineProperty(process, "platform", { value: "win32" });
      const winLookup = createSharedStoreLookup({
        sdk: fakeSdk(() => listEvents([upper])),
      });
      await winLookup.refresh(ROOT, "load-1");
      expect(winLookup.useOf(ROOT)).toBe("yes");

      Object.defineProperty(process, "platform", { value: "linux" });
      const linuxLookup = createSharedStoreLookup({
        sdk: fakeSdk(() => listEvents([upper])),
      });
      await linuxLookup.refresh(ROOT, "load-1");
      expect(linuxLookup.useOf(ROOT)).toBe(upper === ROOT ? "yes" : "no");
    } finally {
      Object.defineProperty(process, "platform", { value: original });
    }
  });
});

describe("shared store bound", () => {
  const rootN = (i: number) => path.resolve(`/work/repo-${i}`);

  it("keeps at most 32 roots, evicting the oldest first", async () => {
    const sdk = fakeSdk(() => listEvents([rootN(0), rootN(1), rootN(32)]));
    const lookup = createSharedStoreLookup({ sdk });
    for (let i = 0; i < 32; i++) await lookup.refresh(rootN(i), "load-1");
    await lookup.refresh(rootN(0), "load-2");
    expect(lookup.useOf(rootN(0))).toBe("yes");

    await lookup.refresh(rootN(32), "load-1");
    expect(lookup.useOf(rootN(0))).toBe("unknown");
    expect(lookup.storePathOf(rootN(0))).toBeUndefined();
    expect(lookup.useOf(rootN(1))).toBe("yes");
    expect(lookup.useOf(rootN(32))).toBe("yes");
  });

  it("settles a refresh whose root is evicted mid-flight", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const sdk = fakeSdk(async () => {
      if (first) {
        first = false;
        await gate;
      }
      return listEvents([rootN(0)]);
    });
    const lookup = createSharedStoreLookup({ sdk });
    const pending = lookup.refresh(rootN(0), "load-1");
    for (let i = 1; i <= 32; i++) await lookup.refresh(rootN(i), "load-1");
    release();

    await expect(pending).resolves.toBeUndefined();
    expect(lookup.useOf(rootN(0))).toBe("unknown");
    expect(lookup.useOf(rootN(1))).toBe("no");
  });
});
