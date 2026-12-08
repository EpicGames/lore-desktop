// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreErrorCode, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

import {
  createDescriptionImageReader,
  initDescriptionImageIPC,
  MAX_DESCRIPTION_IMAGE_BYTES,
  shutdownDescriptionImageIPC,
  type DescriptionImageSdk,
} from "./descriptionImage";
import { createCommandTimeline } from "../observability/commandTimeline";
import { createHandleRegistry } from "../observability/handleRegistry";

import type { CommandRecord } from "../observability/types";

vi.mock("@lore-vcs/sdk", () => ({ lore: {} }));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const HASH = "a".repeat(64);
const CONTEXT = "b".repeat(32);
const ADDRESS = `${HASH}-${CONTEXT}`;
const REPOSITORY_PATH = "/repos/game";
const REPOSITORY_ID = "c".repeat(32);
const REMOTE_URL = "lores://lore.example.com";

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const GIF = new TextEncoder().encode("GIF89a....");
const WEBP = new TextEncoder().encode("RIFF\x10\x00\x00\x00WEBPVP8 ");
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"/>'
);
const HTML = new TextEncoder().encode("<!doctype html><script>1</script>");

interface Fragment {
  offset: number;
  bytes: Uint8Array;
}

interface FakeOptions {
  // Delivered back to back from offset 0.
  chunks?: Uint8Array[];
  // Delivered as given, with explicit offsets; overrides chunks.
  fragments?: Fragment[];
  // null omits the GET_HEADER event entirely.
  headerSize?: number | null;
  itemErrorCode?: number;
  repositoryInfo?: { id: string; remoteUrl: string } | null;
  // Every storageGet stream waits on this before delivering any event.
  gate?: Promise<void>;
}

function contiguous(chunks: Uint8Array[]): Fragment[] {
  let offset = 0;
  return chunks.map((bytes) => {
    const fragment = { offset, bytes };
    offset += bytes.length;
    return fragment;
  });
}

function fakeSdk(options: FakeOptions = {}) {
  const calls: Array<{ name: string; globals: unknown; args: unknown }> = [];
  const fragments = options.fragments ?? contiguous(options.chunks ?? [PNG]);
  const headerSize =
    options.headerSize === undefined
      ? Math.max(0, ...fragments.map((f) => f.offset + f.bytes.length))
      : options.headerSize;

  // Resolves once storageGet has been called `count` times, so tests wait on
  // the reader reaching a state rather than on timer turns.
  const readWaiters: Array<{ count: number; resolve: () => void }> = [];
  const readCount = () => calls.filter((c) => c.name === "storageGet").length;
  const untilReads = (count: number) =>
    new Promise<void>((resolve) => {
      if (readCount() >= count) resolve();
      else readWaiters.push({ count, resolve });
    });
  const notifyReads = () => {
    for (const waiter of [...readWaiters]) {
      if (readCount() >= waiter.count) {
        readWaiters.splice(readWaiters.indexOf(waiter), 1);
        waiter.resolve();
      }
    }
  };
  const repositoryInfo =
    options.repositoryInfo === undefined
      ? { id: REPOSITORY_ID, remoteUrl: REMOTE_URL }
      : options.repositoryInfo;

  const stream =
    (name: string, events: () => unknown[], gate?: Promise<void>) =>
    (globals: unknown, args: unknown) => {
      calls.push({ name, globals, args });
      notifyReads();
      return {
        async *asyncIter() {
          if (gate) await gate;
          yield* events();
        },
      };
    };

  const sdk = {
    repositoryInfo: stream("repositoryInfo", () => [
      ...(repositoryInfo
        ? [{ tag: LoreEventTag.REPOSITORY_DATA, data: repositoryInfo }]
        : []),
      { tag: LoreEventTag.COMPLETE, data: { status: 0 } },
    ]),
    storageOpen: stream("storageOpen", () => [
      { tag: LoreEventTag.STORAGE_OPENED, data: { handleId: 7 } },
      { tag: LoreEventTag.COMPLETE, data: { status: 0 } },
    ]),
    storageGet: stream(
      "storageGet",
      () => {
        const data = fragments.map(({ offset, bytes }) => ({
          tag: LoreEventTag.STORAGE_GET_DATA,
          data: { id: 1, offset, bytes },
        }));
        return [
          ...(headerSize === null
            ? []
            : [
                {
                  tag: LoreEventTag.STORAGE_GET_HEADER,
                  data: { id: 1, sizeContent: headerSize },
                },
              ]),
          ...data,
          {
            tag: LoreEventTag.STORAGE_GET_ITEM_COMPLETE,
            data: {
              id: 1,
              error: {
                errorCode: options.itemErrorCode ?? LoreErrorCode.NONE,
                message: options.itemErrorCode ? "boom" : "",
              },
            },
          },
          { tag: LoreEventTag.COMPLETE, data: { status: 0 } },
        ];
      },
      options.gate
    ),
    storageClose: stream("storageClose", () => [
      { tag: LoreEventTag.COMPLETE, data: { status: 0 } },
    ]),
  };

  return { sdk: sdk as unknown as DescriptionImageSdk, calls, untilReads };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createDescriptionImageReader", () => {
  it("returns the bytes and sniffed mime type for a valid address", async () => {
    const { sdk, calls } = fakeSdk({ chunks: [PNG] });
    const read = createDescriptionImageReader(sdk);

    const result = await read(ADDRESS, REPOSITORY_PATH);

    expect(result).toEqual({
      ok: true,
      mimeType: "image/png",
      bytes: PNG,
      repositoryId: REPOSITORY_ID,
    });
    const open = calls.find((c) => c.name === "storageOpen");
    expect(open?.args).toEqual({
      repositoryPath: REPOSITORY_PATH,
      hasRemoteConfig: true,
      remoteConfig: { remoteUrl: REMOTE_URL },
    });
    const get = calls.find((c) => c.name === "storageGet");
    expect(get?.args).toMatchObject({
      handle: { handleId: 7 },
      items: [
        {
          partition: REPOSITORY_ID,
          address: { hash: HASH, context: CONTEXT },
          localCache: false,
        },
      ],
    });
    expect(calls.map((c) => c.name)).toEqual([
      "repositoryInfo",
      "storageOpen",
      "storageGet",
      "storageClose",
    ]);
  });

  it("reassembles bytes delivered as several fragments", async () => {
    const { sdk } = fakeSdk({ chunks: [JPEG.slice(0, 3), JPEG.slice(3)] });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({
      ok: true,
      mimeType: "image/jpeg",
      bytes: JPEG,
      repositoryId: REPOSITORY_ID,
    });
  });

  it.each([
    ["GIF", GIF, "image/gif"],
    ["WebP", WEBP, "image/webp"],
  ])("accepts %s by magic number", async (_name, bytes, mimeType) => {
    const { sdk } = fakeSdk({ chunks: [bytes] });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toMatchObject({ ok: true, mimeType });
  });

  it.each([
    ["path traversal", `../${ADDRESS}`],
    ["a path", `${HASH}/${CONTEXT}`],
    ["a URL", `https://evil.example.com/${ADDRESS}`],
    ["the crowd:// prefix", `crowd://${ADDRESS}`],
    ["a short hash", `${"a".repeat(63)}-${CONTEXT}`],
    ["a long context", `${HASH}-${"b".repeat(33)}`],
    ["no dash", `${HASH}${CONTEXT}`],
    ["uppercase hex", ADDRESS.toUpperCase()],
    ["non-hex", `${"g".repeat(64)}-${CONTEXT}`],
    ["a trailing newline", `${ADDRESS}\n`],
    ["empty", ""],
    ["a number", 42],
    ["an object", { hash: HASH, context: CONTEXT }],
    ["undefined", undefined],
  ])("refuses %s without any SDK call", async (_name, address) => {
    const { sdk, calls } = fakeSdk();

    const result = await createDescriptionImageReader(sdk)(
      address,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "invalid-address" });
    expect(calls).toEqual([]);
  });

  it("refuses when no repository is loaded, without any SDK call", async () => {
    const { sdk, calls } = fakeSdk();

    const result = await createDescriptionImageReader(sdk)(ADDRESS, "");

    expect(result).toEqual({ ok: false, reason: "no-repository" });
    expect(calls).toEqual([]);
  });

  it("refuses content whose header reports more than the cap, before reading it", async () => {
    const { sdk } = fakeSdk({
      chunks: [PNG],
      headerSize: MAX_DESCRIPTION_IMAGE_BYTES + 1,
    });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "too-large" });
  });

  it("refuses by bytes received even when the header under-reports", async () => {
    const half = new Uint8Array(MAX_DESCRIPTION_IMAGE_BYTES / 2 + 1);
    half.set(PNG);
    const { sdk, calls } = fakeSdk({ chunks: [half, half], headerSize: 10 });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "too-large" });
    expect(calls.at(-1)?.name).toBe("storageClose");
  });

  it.each([
    ["SVG", SVG],
    ["HTML", HTML],
    ["random bytes", Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])],
    ["empty content", new Uint8Array(0)],
  ])("refuses %s", async (_name, bytes) => {
    const { sdk } = fakeSdk({ chunks: [bytes] });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "unsupported-type" });
  });

  it("reports an absent address as not-found and logs it", async () => {
    const { sdk, calls } = fakeSdk({
      itemErrorCode: LoreErrorCode.ADDRESS_NOT_FOUND,
    });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "not-found" });
    expect(log.warn).toHaveBeenCalled();
    expect(calls.at(-1)?.name).toBe("storageClose");
  });

  it("fails without a raw error when the repository has no remote id", async () => {
    const { sdk, calls } = fakeSdk({ repositoryInfo: null });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(calls.map((c) => c.name)).toEqual(["repositoryInfo"]);
  });

  it("fails with a short refusal when the SDK throws, logging the error", async () => {
    const { sdk } = fakeSdk();
    sdk.storageOpen = (() => {
      throw new Error("native exploded at 0xdeadbeef");
    }) as unknown as DescriptionImageSdk["storageOpen"];

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(log.error).toHaveBeenCalled();
  });

  it("looks up the repository's remote once per repository", async () => {
    const { sdk, calls } = fakeSdk();
    const read = createDescriptionImageReader(sdk);

    await read(ADDRESS, REPOSITORY_PATH);
    await read(ADDRESS, REPOSITORY_PATH);

    expect(calls.filter((c) => c.name === "repositoryInfo")).toHaveLength(1);
  });
});

describe("createDescriptionImageReader — memory", () => {
  it("reassembles content when the header under-reports but stays within the cap", async () => {
    const tail = new Uint8Array(1000).fill(7);
    const { sdk } = fakeSdk({ chunks: [PNG, tail], headerSize: 4 });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toMatchObject({ ok: true, mimeType: "image/png" });
    const bytes = (result as { bytes: Uint8Array }).bytes;
    expect(bytes.length).toBe(PNG.length + tail.length);
    expect(Array.from(bytes.subarray(0, PNG.length))).toEqual(Array.from(PNG));
    expect(bytes[bytes.length - 1]).toBe(7);
  });

  it("trims to the bytes received when the header over-reports", async () => {
    const { sdk } = fakeSdk({ chunks: [PNG], headerSize: 4096 });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({
      ok: true,
      mimeType: "image/png",
      bytes: PNG,
      repositoryId: REPOSITORY_ID,
    });
    expect((result as { bytes: Uint8Array }).bytes.buffer.byteLength).toBe(
      PNG.length
    );
  });

  it("reads content delivered without any header", async () => {
    const { sdk } = fakeSdk({
      chunks: [JPEG.slice(0, 2), JPEG.slice(2)],
      headerSize: null,
    });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toEqual({
      ok: true,
      mimeType: "image/jpeg",
      bytes: JPEG,
      repositoryId: REPOSITORY_ID,
    });
  });
});

describe("createDescriptionImageReader — fragment coverage", () => {
  const readFragments = (fragments: Fragment[], headerSize?: number | null) =>
    createDescriptionImageReader(fakeSdk({ fragments, headerSize }).sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

  it("reassembles out-of-order contiguous fragments exactly", async () => {
    const result = await readFragments([
      { offset: 6, bytes: PNG.slice(6) },
      { offset: 0, bytes: PNG.slice(0, 6) },
    ]);

    expect(result).toEqual({
      ok: true,
      mimeType: "image/png",
      bytes: PNG,
      repositoryId: REPOSITORY_ID,
    });
  });

  it("refuses content with a gap instead of zero-filling it", async () => {
    const result = await readFragments([
      { offset: 0, bytes: PNG },
      { offset: PNG.length + 100, bytes: Uint8Array.from([1, 2, 3]) },
    ]);

    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("gap"));
  });

  it("refuses a gap even when no header announced the size", async () => {
    const result = await readFragments(
      [
        { offset: 0, bytes: PNG.slice(0, 8) },
        { offset: 9, bytes: PNG.slice(9) },
      ],
      null
    );

    expect(result).toEqual({ ok: false, reason: "failed" });
  });

  it("accepts fragments whose overlap is identical", async () => {
    const result = await readFragments([
      { offset: 0, bytes: PNG.slice(0, 9) },
      { offset: 4, bytes: PNG.slice(4) },
    ]);

    expect(result).toEqual({
      ok: true,
      mimeType: "image/png",
      bytes: PNG,
      repositoryId: REPOSITORY_ID,
    });
  });

  it("refuses fragments whose overlap disagrees", async () => {
    const result = await readFragments([
      { offset: 0, bytes: PNG },
      { offset: 8, bytes: Uint8Array.from([9, 9]) },
    ]);

    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("overlap"));
  });

  it("refuses a negative fragment offset", async () => {
    const result = await readFragments([
      { offset: 0, bytes: PNG },
      { offset: -2, bytes: Uint8Array.from([1, 2]) },
    ]);

    expect(result).toEqual({ ok: false, reason: "failed" });
  });
});

describe("createDescriptionImageReader — concurrency", () => {
  const addressFor = (i: number) =>
    `${i.toString(16).padStart(64, "0")}-${CONTEXT}`;

  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  }

  const readCalls = (calls: Array<{ name: string }>) =>
    calls.filter((c) => c.name === "storageGet").length;

  // Once the first three reads are parked on the gate, everything else is
  // parked on a slot that only a finishing read releases: nothing can move,
  // so the assertions below are not racing anything.
  it("holds a 4th read until one of the first three finishes", async () => {
    const gate = deferred();
    const { sdk, calls, untilReads } = fakeSdk({ gate: gate.promise });
    const read = createDescriptionImageReader(sdk);

    const results = [1, 2, 3, 4].map((i) =>
      read(addressFor(i), REPOSITORY_PATH)
    );
    await untilReads(3);
    expect(readCalls(calls)).toBe(3);

    gate.resolve();
    const settled = await Promise.all(results);

    expect(readCalls(calls)).toBe(4);
    expect(settled.every((r) => r.ok)).toBe(true);
  });

  it("refuses busy, without any SDK call, once 32 reads are queued", async () => {
    const gate = deferred();
    const { sdk, calls, untilReads } = fakeSdk({ gate: gate.promise });
    const read = createDescriptionImageReader(sdk);

    const accepted = Array.from({ length: 3 + 32 }, (_, i) =>
      read(addressFor(i), REPOSITORY_PATH)
    );
    await untilReads(3);
    const callsBefore = calls.length;

    const refused = await read(addressFor(99), REPOSITORY_PATH);

    expect(refused).toEqual({ ok: false, reason: "busy" });
    expect(calls.length).toBe(callsBefore);

    gate.resolve();
    expect((await Promise.all(accepted)).every((r) => r.ok)).toBe(true);
  });

  it("admits exactly 3 running and 32 queued from a synchronous burst of 40", async () => {
    const gate = deferred();
    const { sdk, calls, untilReads } = fakeSdk({ gate: gate.promise });
    const read = createDescriptionImageReader(sdk);

    // No await between calls: every admission decision happens in one turn.
    const results = Array.from({ length: 40 }, (_, i) =>
      read(addressFor(i), REPOSITORY_PATH)
    );
    await untilReads(3);
    expect(readCalls(calls)).toBe(3);

    gate.resolve();
    const settled = await Promise.all(results);

    expect(settled.filter((r) => r.ok)).toHaveLength(35);
    expect(settled.filter((r) => !r.ok && r.reason === "busy")).toHaveLength(5);
    // The refused five are the last five, and none of them reached the SDK.
    expect(settled.slice(35).every((r) => !r.ok && r.reason === "busy")).toBe(
      true
    );
    expect(readCalls(calls)).toBe(35);
    expect(calls.filter((c) => c.name === "storageOpen")).toHaveLength(35);
  });

  it("shares one read between identical in-flight requests", async () => {
    const gate = deferred();
    const { sdk, calls } = fakeSdk({ gate: gate.promise });
    const read = createDescriptionImageReader(sdk);

    const first = read(ADDRESS, REPOSITORY_PATH);
    const second = read(ADDRESS, REPOSITORY_PATH);
    gate.resolve();

    expect(await first).toEqual(await second);
    expect(readCalls(calls)).toBe(1);
  });

  it("does not count a shared request against the queue", async () => {
    const gate = deferred();
    const { sdk, untilReads } = fakeSdk({ gate: gate.promise });
    const read = createDescriptionImageReader(sdk);

    const accepted = Array.from({ length: 3 + 32 }, (_, i) =>
      read(addressFor(i), REPOSITORY_PATH)
    );
    await untilReads(3);

    const shared = read(addressFor(0), REPOSITORY_PATH);
    gate.resolve();

    expect(await shared).toMatchObject({ ok: true });
    await Promise.all(accepted);
  });

  it("releases the slot when a read fails", async () => {
    const { sdk, calls } = fakeSdk();
    sdk.storageOpen = ((...args: unknown[]) => {
      calls.push({ name: "storageOpen", globals: args[0], args: args[1] });
      throw new Error("native exploded");
    }) as unknown as DescriptionImageSdk["storageOpen"];
    const read = createDescriptionImageReader(sdk);

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => read(addressFor(i), REPOSITORY_PATH))
    );

    expect(results.every((r) => !r.ok && r.reason === "failed")).toBe(true);
    expect(calls.filter((c) => c.name === "storageOpen")).toHaveLength(10);
  });
});

describe("main-direct", () => {
  const UUID_V4 =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const SDK_CALLS = [
    "repositoryInfo",
    "storageOpen",
    "storageGet",
    "storageClose",
  ];

  function recorder() {
    const records: CommandRecord[] = [];
    const scheduled: Array<() => void> = [];
    const handles = createHandleRegistry();
    const timeline = createCommandTimeline({
      emit: (r) => {
        if (r.kind === "command") records.push(r);
      },
      now: () => 0,
      nowIso: () => "2026-11-24T00:00:00.000Z",
      context: () => ({ viewScope: "full", sharedStore: "no" }),
      sharedStorePathOf: () => undefined,
      handles,
      schedule: (fn) => {
        scheduled.push(fn);
        return () => {};
      },
    });
    const flush = () => scheduled.splice(0).forEach((fn) => fn());
    return { records, handles, timeline, flush };
  }

  it("records each SDK call on the main-direct lane under its globals' correlationId", async () => {
    const { sdk, calls } = fakeSdk({ chunks: [PNG] });
    const { records, handles, timeline, flush } = recorder();
    const add = vi.spyOn(handles, "add");

    const result = await createDescriptionImageReader(sdk, {
      timeline,
      handles,
    })(ADDRESS, REPOSITORY_PATH);
    flush();

    expect(result).toMatchObject({ ok: true, mimeType: "image/png" });
    expect(calls.map((c) => c.name)).toEqual(SDK_CALLS);
    const ids = calls.map(
      (c) => (c.globals as { correlationId: string }).correlationId
    );
    for (const call of calls) {
      expect(call.globals).toEqual({
        repositoryPath: REPOSITORY_PATH,
        correlationId: expect.stringMatching(UUID_V4),
      });
    }
    expect(new Set(ids).size).toBe(SDK_CALLS.length);
    expect(records.map((r) => [r.command, r.lane, r.status])).toEqual(
      SDK_CALLS.map((command) => [command, "main-direct", 0])
    );
    expect(records.map((r) => r.correlationId)).toEqual(ids);
    for (const r of records) {
      expect(r.marks.dispatched).toEqual(expect.any(Number));
      expect(r.marks.firstEvent).toEqual(expect.any(Number));
    }
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        handleId: 7,
        kind: "store",
        repositoryRoot: REPOSITORY_PATH,
        lane: "main-direct",
      })
    );
    expect(handles.list(REPOSITORY_PATH)).toEqual([]);
  });

  it("ends the record when a call throws", async () => {
    const { sdk } = fakeSdk();
    sdk.storageOpen = (() => {
      throw new Error("native exploded");
    }) as unknown as DescriptionImageSdk["storageOpen"];
    const { records, handles, timeline, flush } = recorder();

    const result = await createDescriptionImageReader(sdk, {
      timeline,
      handles,
    })(ADDRESS, REPOSITORY_PATH);
    flush();

    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(timeline.inFlightCount()).toBe(0);
    expect(records.map((r) => [r.command, r.status])).toEqual([
      ["repositoryInfo", 0],
      ["storageOpen", 1],
    ]);
  });

  it("passes the same globals as before without a recorder", async () => {
    const { sdk, calls } = fakeSdk({ chunks: [PNG] });

    const result = await createDescriptionImageReader(sdk)(
      ADDRESS,
      REPOSITORY_PATH
    );

    expect(result).toMatchObject({ ok: true });
    expect(calls.map((c) => c.globals)).toEqual(
      SDK_CALLS.map(() => ({ repositoryPath: REPOSITORY_PATH }))
    );
  });
});

describe("initDescriptionImageIPC", () => {
  it("serves the loaded repository from main's getter and removes the handler on shutdown", async () => {
    const handlers: Record<string, (...args: unknown[]) => unknown> = {};
    const ipcMain = {
      handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => {
        handlers[channel] = fn;
      }),
      removeHandler: vi.fn(),
    } as unknown as Electron.IpcMain;
    const { sdk } = fakeSdk();

    initDescriptionImageIPC(ipcMain, () => "", sdk);
    const result = await handlers[ipcEvent.REVISION_DESCRIPTION_IMAGE](
      {},
      ADDRESS
    );
    shutdownDescriptionImageIPC();

    expect(result).toEqual({ ok: false, reason: "no-repository" });
    expect(ipcMain.removeHandler).toHaveBeenCalledWith(
      ipcEvent.REVISION_DESCRIPTION_IMAGE
    );
  });
});
