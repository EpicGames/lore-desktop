// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { createOperationRegistry, saturatingIncrement } from "../operations";

import type { OperationRecord, SharedStoreUse, ViewScope } from "../types";

const ROOT = "/work/repo";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface Ctx {
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
  viewScope: ViewScope;
  sharedStore: SharedStoreUse;
}

function harness(
  opts: { maxOpenPerSender?: number; contexts?: Record<string, Ctx> } = {}
) {
  let t = 1000;
  const timers: { at: number; fn: () => void; cancelled: boolean }[] = [];
  const records: OperationRecord[] = [];
  const registry = createOperationRegistry({
    emit: (r) => records.push(r),
    now: () => t,
    nowIso: () => "2026-11-26T00:00:00.000Z",
    context: (root) =>
      (root && opts.contexts?.[root]) || {
        viewScope: "unknown",
        sharedStore: "unknown",
      },
    schedule(fn, ms) {
      const timer = { at: t + ms, fn, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    maxOpenPerSender: opts.maxOpenPerSender,
    readTimeoutMs: 1000,
    writeTimeoutMs: 5000,
  });

  function advance(ms: number) {
    const target = t + ms;
    for (;;) {
      const due = timers
        .filter((x) => !x.cancelled && x.at <= target)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      t = Math.max(t, due.at);
      due.cancelled = true;
      due.fn();
    }
    t = target;
  }

  let nextKey = 0;
  function openOp(
    over: Partial<Parameters<typeof registry.open>[1]> = {},
    sender: number | string = 1
  ): string {
    const key = `key${nextKey++}`;
    const accepted = registry.open(sender, {
      key,
      kind: "selectFile",
      trigger: "user",
      ...over,
    });
    if (!accepted) throw new Error("open failed");
    return typeof over.key === "string" ? over.key : key;
  }

  // The id main minted for a sender's key, as records carry it.
  function idOf(key: string, sender: number | string = 1): string {
    const id = registry.recordIdFor(sender, key);
    if (id === undefined) throw new Error(`no record id for ${key}`);
    return id;
  }

  return { registry, records, advance, openOp, idOf };
}

describe("open", () => {
  it("accepts a valid key and mints a UUID that is not the key", () => {
    const { registry, records, openOp, idOf } = harness();
    const key = openOp({ key: "Ab3_-xYz0123456789abcd" });
    expect(registry.openCount()).toBe(1);
    const id = idOf(key);
    expect(id).toMatch(UUID);
    expect(id).not.toBe(key);
    registry.settle(1, key, "ok");
    expect(records[0].operationId).toBe(id);
  });

  it.each([
    ["kind", { kind: "nope" }],
    ["prototype kind", { kind: "toString" }],
    ["trigger", { trigger: "cron" }],
    ["metaKinds element", { metaKinds: ["lock", "path/to/file"] }],
    ["metaKinds non-array", { metaKinds: "lock" }],
    ["removed metaKind staged", { metaKinds: ["lock", "staged"] }],
    ["removed metaKind storeIndex", { metaKinds: ["storeIndex"] }],
    ["missing key", { key: undefined }],
    ["numeric key", { key: 42 }],
    ["empty key", { key: "" }],
    ["key with a slash", { key: "a/b" }],
    ["key with a NUL", { key: "a\u0000b" }],
    ["65-character key", { key: "a".repeat(65) }],
  ])("refuses an invalid %s", (_, over) => {
    const { registry } = harness();
    expect(
      registry.open(1, {
        key: "k",
        kind: "selectFile",
        trigger: "user",
        ...over,
      })
    ).toBe(false);
    expect(registry.openCount()).toBe(0);
  });

  it("accepts a 64-character key", () => {
    const { registry } = harness();
    expect(
      registry.open(1, { key: "a".repeat(64), kind: "commit", trigger: "user" })
    ).toBe(true);
  });

  it("refuses a key the sender already has open or recently closed", () => {
    const { registry, openOp, idOf } = harness();
    openOp({ key: "dup" });
    const first = idOf("dup");
    const req = { key: "dup", kind: "selectFile", trigger: "user" };
    expect(registry.open(1, req)).toBe(false);
    registry.settle(1, "dup", "ok");
    expect(registry.open(1, req)).toBe(false);
    expect(idOf("dup")).toBe(first);
    expect(registry.openCount()).toBe(0);
  });

  it("treats the same key from another sender as its own operation", () => {
    const { registry, records, openOp, idOf } = harness();
    openOp({ key: "shared" }, 1);
    openOp({ key: "shared" }, 2);
    expect(registry.openCount()).toBe(2);
    expect(idOf("shared", 1)).not.toBe(idOf("shared", 2));
    registry.settle(2, "shared", "error");
    expect(registry.owns(1, "shared")).toBe(true);
    expect(registry.openCount()).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      operationId: idOf("shared", 2),
      outcome: "error",
    });
  });

  it("translates a cause while it is open and after it settled", () => {
    const { registry, records, openOp, idOf } = harness();
    const cause = openOp();
    const whileOpen = openOp({ cause });
    registry.settle(1, cause, "ok");
    const afterSettle = openOp({ cause });
    registry.settle(1, whileOpen, "ok");
    registry.settle(1, afterSettle, "ok");
    expect(records[1].cause).toBe(idOf(cause));
    expect(records[2].cause).toBe(idOf(cause));
  });

  it("omits an unknown cause and another sender's cause", () => {
    const { registry, records, openOp } = harness();
    const foreign = openOp({}, 2);
    const unknown = openOp({ cause: "not-ours" });
    const crossSender = openOp({ cause: foreign });
    const prototypeName = openOp({ cause: "__proto__" });
    registry.settle(1, unknown, "ok");
    registry.settle(1, crossSender, "ok");
    registry.settle(1, prototypeName, "ok");
    for (const r of records) expect(r).not.toHaveProperty("cause");
  });

  it("abandons the sender's oldest open operation over the cap", () => {
    const { registry, records, openOp, idOf } = harness({
      maxOpenPerSender: 2,
    });
    const a = openOp();
    openOp();
    openOp({}, 2);
    openOp();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      operationId: idOf(a),
      outcome: "abandoned",
    });
    expect(registry.openCount()).toBe(3);
  });

  it("scopes owns to the sender that opened it", () => {
    const { registry, openOp } = harness();
    const key = openOp({}, 1);
    expect(registry.owns(1, key)).toBe(true);
    expect(registry.owns("1", key)).toBe(true);
    expect(registry.owns(2, key)).toBe(false);
    expect(registry.owns(1, "not-ours")).toBe(false);
    expect(registry.recordIdFor(2, key)).toBeUndefined();
    expect(registry.recordIdFor(1, "not-ours")).toBeUndefined();
  });
});

describe("recent ring", () => {
  function closeMany(
    h: ReturnType<typeof harness>,
    n: number,
    sender: number = 1
  ): string[] {
    const keys: string[] = [];
    for (let i = 0; i < n; i++) {
      const key = h.openOp({}, sender);
      keys.push(key);
      h.registry.settle(sender, key, "ok");
    }
    return keys;
  }

  it("forgets the sender's oldest closed key after 257 closes past its grace", () => {
    const h = harness();
    const { registry, advance } = h;
    const keys = closeMany(h, 256);
    advance(10_001);
    keys.push(...closeMany(h, 1));
    expect(registry.recordIdFor(1, keys[0])).toBeUndefined();
    expect(registry.recordIdFor(1, keys[1])).toEqual(expect.any(String));
    expect(registry.recordIdFor(1, keys[256])).toEqual(expect.any(String));
    // An evicted key can be opened again, as a new operation.
    expect(
      registry.open(1, { key: keys[0], kind: "selectFile", trigger: "user" })
    ).toBe(true);
  });

  it("never evicts a key within its grace, and skips remembering instead", () => {
    const h = harness();
    const { registry, advance } = h;
    const keys = closeMany(h, 257);
    expect(registry.owns(1, keys[0])).toBe(true);
    expect(registry.recordIdFor(1, keys[0])).toEqual(expect.any(String));
    expect(registry.recordIdFor(1, keys[255])).toEqual(expect.any(String));
    expect(registry.recordIdFor(1, keys[256])).toBeUndefined();
    expect(registry.owns(1, keys[256])).toBe(false);

    advance(10_000);
    closeMany(h, 1);
    // Exactly 10 s old is still within grace.
    expect(registry.owns(1, keys[0])).toBe(true);
    advance(1);
    closeMany(h, 1);
    expect(registry.recordIdFor(1, keys[0])).toBeUndefined();
    expect(registry.owns(1, keys[0])).toBe(false);
    expect(registry.owns(1, keys[1])).toBe(false);
    expect(registry.recordIdFor(1, keys[1])).toEqual(expect.any(String));
  });

  it("keeps one sender's closes from evicting another's", () => {
    const h = harness();
    const { registry, records, openOp, idOf } = h;
    const [b] = closeMany(h, 1, 2);
    const bId = idOf(b, 2);
    closeMany(h, 300, 1);
    expect(registry.owns(2, b)).toBe(true);
    const caused = openOp({ cause: b }, 2);
    registry.settle(2, caused, "ok");
    expect(records.at(-1)).toMatchObject({
      operationId: idOf(caused, 2),
      cause: bId,
    });
  });

  it("keeps an open operation resolvable regardless of the ring", () => {
    const { registry, openOp, idOf } = harness();
    const held = openOp({ kind: "commit" });
    for (let i = 0; i < 1100; i++) registry.settle(1, openOp(), "ok");
    expect(idOf(held)).toMatch(UUID);
  });
});

describe("dropSender", () => {
  it("abandons the sender's open operations and forgets its keys", () => {
    const { registry, records, advance, openOp, idOf } = harness();
    const read = openOp();
    const write = openOp({ kind: "commit" });
    const settled = openOp();
    registry.settle(1, settled, "ok");
    const other = openOp({}, 2);
    const ids = [idOf(read), idOf(write)];
    records.length = 0;

    registry.dropSender(1);

    expect(records.map((r) => r.operationId)).toEqual(ids);
    expect(records.every((r) => r.outcome === "abandoned")).toBe(true);
    expect(registry.openCount()).toBe(1);
    for (const key of [read, write, settled]) {
      expect(registry.owns(1, key)).toBe(false);
      expect(registry.recordIdFor(1, key)).toBeUndefined();
    }

    registry.settle(1, read, "ok");
    registry.addCached(1, write);
    registry.supersede(1, write, read);
    expect(registry.owns(2, other)).toBe(true);
    advance(10_000);
    expect(records.filter((r) => ids.includes(r.operationId))).toHaveLength(2);
  });

  it("does nothing for a sender with no operations", () => {
    const { registry, records } = harness();
    expect(() => registry.dropSender(9)).not.toThrow();
    expect(records).toHaveLength(0);
  });
});

describe("record", () => {
  it("emits once on settle and ignores a second settle", () => {
    const { registry, records, advance, openOp, idOf } = harness();
    const key = openOp();
    advance(10);
    registry.settle(1, key, "ok");
    registry.settle(1, key, "error");
    registry.supersede(1, key, openOp());
    advance(10_000);
    registry.flushAll();
    expect(records.filter((r) => r.operationId === idOf(key))).toHaveLength(1);
    expect(records[0]).toMatchObject({
      outcome: "ok",
      marks: { settled: 1010 },
    });
  });

  it("emits once on supersede, with the superseder's minted id", () => {
    const { registry, records, openOp, idOf } = harness();
    const key = openOp();
    const by = openOp();
    registry.supersede(1, key, by);
    registry.settle(1, key, "ok");
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      operationId: idOf(key),
      outcome: "superseded",
      supersededBy: idOf(by),
    });
  });

  it("translates a superseder that already settled", () => {
    const { registry, records, openOp, idOf } = harness();
    const key = openOp();
    const by = openOp();
    registry.settle(1, by, "ok");
    registry.supersede(1, key, by);
    expect(records[1]).toMatchObject({ supersededBy: idOf(by) });
  });

  it("refuses a self superseder", () => {
    const { registry, records, openOp } = harness();
    const key = openOp();
    registry.supersede(1, key, key);
    expect(records).toHaveLength(0);
    expect(registry.owns(1, key)).toBe(true);
  });

  it("refuses to supersede a source the sender does not own", () => {
    const { registry, records, openOp } = harness();
    const key = openOp({}, 1);
    const by = openOp({}, 2);
    registry.supersede(2, key, by);
    expect(records).toHaveLength(0);
    expect(registry.owns(1, key)).toBe(true);
  });

  it("closes the source without supersededBy when by does not translate", () => {
    const { registry, records, openOp, idOf } = harness();
    const refused = "refusedKey";
    expect(
      registry.open(1, { key: refused, kind: "nope", trigger: "user" })
    ).toBe(false);
    const foreign = openOp({}, 2);
    const sources = [openOp(), openOp(), openOp()];
    const ids = sources.map((k) => idOf(k));
    registry.supersede(1, sources[0], refused);
    registry.supersede(1, sources[1], foreign);
    registry.supersede(1, sources[2], "never-opened");
    expect(records.map((r) => r.operationId)).toEqual(ids);
    for (const r of records) {
      expect(r.outcome).toBe("superseded");
      expect(r).not.toHaveProperty("supersededBy");
    }
    expect(registry.owns(2, foreign)).toBe(true);
    expect(registry.openCount()).toBe(1);
  });

  it("ignores mutators for another sender's key", () => {
    const { registry, records, openOp } = harness();
    const key = openOp({}, 1);
    registry.addCommand(2, key, "cmd");
    registry.addJoined(2, key, "j");
    registry.addCached(2, key);
    registry.addStep(2, key, {
      type: "step",
      name: "readFile",
      durationMs: 1,
      startOffsetMs: 0,
    });
    registry.markFirstVisible(2, key, 1000, false);
    registry.settle(2, key, "ok");
    registry.supersede(2, key, key);
    expect(records).toHaveLength(0);
    registry.settle(1, key, "ok");
    expect(records[0]).toMatchObject({
      commands: { started: [], joined: [], cached: 0 },
      steps: [],
      marks: { start: 1000, settled: 1000 },
    });
  });

  it("never writes a renderer key into a record", () => {
    const { registry, records, openOp, advance } = harness();
    const keys = [
      "RendererKeyAAAAAAAAAAA",
      "RendererKeyBBBBBBBBBBB",
      "RendererKeyCCCCCCCCCCC",
      "RendererKeyDDDDDDDDDDD",
    ];
    openOp({ key: keys[0] });
    openOp({ key: keys[1], cause: keys[0] });
    openOp({ key: keys[2], cause: keys[1] });
    openOp({ key: keys[3], cause: keys[0] });
    registry.addCommand(1, keys[1], "cmd-1");
    registry.settle(1, keys[0], "ok");
    registry.supersede(1, keys[1], keys[2]);
    registry.supersede(1, keys[2], keys[0]);
    advance(1000);
    expect(records).toHaveLength(4);
    const journaled = JSON.stringify(records);
    for (const key of keys) expect(journaled).not.toContain(key);
    expect(journaled).not.toContain("RendererKey");
  });

  it("emits once on timeout, with read and write timeouts", () => {
    const { registry, records, advance, openOp, idOf } = harness();
    const read = openOp();
    const write = openOp({ kind: "sync" });
    advance(1000);
    expect(records.map((r) => r.operationId)).toEqual([idOf(read)]);
    advance(4000);
    expect(records.map((r) => r.operationId)).toEqual([
      idOf(read),
      idOf(write),
    ]);
    expect(records.every((r) => r.outcome === "abandoned")).toBe(true);
    expect(records[0].marks).not.toHaveProperty("settled");
    registry.settle(1, read, "ok");
    advance(10_000);
    expect(records).toHaveLength(2);
    expect(registry.openCount()).toBe(0);
  });

  it("emits once per operation on flushAll", () => {
    const { registry, records, advance, openOp } = harness();
    openOp();
    openOp({}, 2);
    registry.flushAll();
    registry.flushAll();
    advance(10_000);
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.outcome === "abandoned")).toBe(true);
    expect(registry.openCount()).toBe(0);
  });

  it("emits the full record shape", () => {
    const { registry, records, advance, openOp, idOf } = harness();
    const cause = openOp();
    const id = openOp({
      kind: "backgroundRefresh",
      trigger: "metaChange",
      cause,
      metaKinds: ["lock", "view", "lock"],
    });
    registry.addCommand(1, id, "cmd-1");
    registry.addCommand(1, id, "has a space");
    registry.addJoined(1, id, "cmd-2");
    registry.addCached(1, id);
    registry.addStep(1, id, {
      type: "ipc",
      channel: "loadRepositoryFile",
      durationMs: 3,
      startOffsetMs: 1,
      ok: true,
    });
    advance(5);
    registry.markFirstVisible(1, id, 1004, true);
    advance(5);
    registry.settle(1, id, "error", 1008);
    expect(records).toEqual([
      {
        kind: "operation",
        schemaVersion: 1,
        timestamp: "2026-11-26T00:00:00.000Z",
        operationId: idOf(id),
        operationKind: "backgroundRefresh",
        trigger: "metaChange",
        marks: { start: 1000, firstVisible: 1004, settled: 1008 },
        firstVisibleFallback: true,
        outcome: "error",
        commands: {
          started: ["cmd-1", "non-opaque"],
          joined: ["cmd-2"],
          cached: 1,
        },
        steps: [
          {
            type: "ipc",
            channel: "loadRepositoryFile",
            durationMs: 3,
            startOffsetMs: 1,
            ok: true,
          },
        ],
        cause: idOf(cause),
        metaKinds: ["lock", "view"],
        files: "unknown",
        revisions: "unknown",
        branches: "unknown",
        viewScope: "unknown",
        sharedStore: "unknown",
      },
    ]);
  });

  it("buckets the repository context", () => {
    const { registry, records, openOp } = harness({
      contexts: {
        [ROOT]: {
          fileCount: 12_000,
          headRevision: 500,
          branchCount: 150,
          viewScope: "partial",
          sharedStore: "yes",
        },
      },
    });
    registry.settle(1, openOp({ repositoryRoot: ROOT }), "ok");
    expect(records[0]).toMatchObject({
      files: "10k-100k",
      revisions: "<1k",
      branches: "100-1k",
      viewScope: "partial",
      sharedStore: "yes",
    });
  });

  it("does not throw when emit throws", () => {
    const registry = createOperationRegistry({
      emit: () => {
        throw new Error("sink down");
      },
      now: () => 0,
      nowIso: () => "",
      context: () => ({ viewScope: "unknown", sharedStore: "unknown" }),
      schedule: () => () => {},
    });
    expect(
      registry.open(1, { key: "k", kind: "commit", trigger: "user" })
    ).toBe(true);
    expect(() => registry.settle(1, "k", "ok")).not.toThrow();
    expect(registry.openCount()).toBe(0);
  });
});

describe("steps", () => {
  it("keeps valid steps and drops invalid ones", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    const valid = {
      type: "ipc",
      channel: "getRepositoryFs",
      durationMs: 2,
      startOffsetMs: 0,
      ok: true,
    };
    registry.addStep(1, id, valid);
    // No step names are listed yet, so every named step is dropped.
    registry.addStep(1, id, {
      type: "step",
      name: "readFile",
      durationMs: 2,
      startOffsetMs: 0,
    });
    registry.addStep(1, id, {
      type: "ipc",
      channel: "deleteEverything",
      durationMs: 1,
      startOffsetMs: 0,
      ok: true,
    });
    registry.addStep(1, id, {
      type: "ipc",
      channel: "getRepositoryFs",
      durationMs: 1,
      startOffsetMs: 0,
    });
    registry.addStep(1, id, { ...valid, durationMs: Number.NaN });
    registry.addStep(1, id, { ...valid, durationMs: Infinity });
    registry.addStep(1, id, { ...valid, startOffsetMs: -1 });
    registry.addStep(1, id, { ...valid, durationMs: "2" });
    registry.addStep(1, id, null);
    registry.settle(1, id, "ok");
    expect(records[0].steps).toEqual([valid]);
    expect(records[0]).not.toHaveProperty("droppedSteps");
  });

  it("caps steps at 64 and counts the drops", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    for (let i = 0; i < 70; i++) {
      registry.addStep(1, id, {
        type: "ipc",
        channel: "getRepositoryFs",
        durationMs: i,
        startOffsetMs: i,
        ok: true,
      });
    }
    registry.settle(1, id, "ok");
    expect(records[0].steps).toHaveLength(64);
    expect(records[0].droppedSteps).toBe(6);
  });
});

describe("joined", () => {
  it("keeps joined and started separate and ignores duplicates", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    registry.addCommand(1, id, "a");
    registry.addCommand(1, id, "a");
    registry.addJoined(1, id, "b");
    registry.addJoined(1, id, "b");
    registry.addJoined(1, id, "a");
    registry.addJoined(1, id, "c");
    registry.addCommand(1, id, "c");
    registry.settle(1, id, "ok");
    expect(records[0].commands).toEqual({
      started: ["a", "c"],
      joined: ["b"],
      cached: 0,
    });
  });

  it("counts cached hits", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    registry.addCached(1, id);
    registry.addCached(1, id);
    registry.addCached(1, "not-ours");
    registry.settle(1, id, "ok");
    expect(records[0].commands.cached).toBe(2);
  });

  it("caps started and joined at 256 each and counts the drops", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    for (let i = 0; i < 260; i++) registry.addCommand(1, id, `s${i}`);
    for (let i = 0; i < 258; i++) registry.addJoined(1, id, `j${i}`);
    registry.addCommand(1, id, "s259");
    registry.addJoined(1, id, "j257");
    registry.settle(1, id, "ok");
    const { commands } = records[0];
    expect(commands.started).toHaveLength(256);
    expect(commands.started[255]).toBe("s255");
    expect(commands.joined).toHaveLength(256);
    // Repeats past the cap (s259, j257) are not remembered, so count again.
    expect(commands.droppedCommands).toBe(8);
  });

  it("forgets ids past the cap, so 300 joined ids stay bounded", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    for (let i = 0; i < 300; i++) registry.addJoined(1, id, `j${i}`);
    expect(() => registry.addJoined(1, id, "j299")).not.toThrow();
    registry.addJoined(1, id, "j0");
    registry.settle(1, id, "ok");
    const { commands } = records[0];
    expect(commands.joined).toHaveLength(256);
    expect(commands.joined).toEqual(
      Array.from({ length: 256 }, (_, i) => `j${i}`)
    );
    expect(commands.droppedCommands).toBe(45);
  });

  it("moves a kept joined id to started without counting a drop", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    for (let i = 0; i < 257; i++) registry.addJoined(1, id, `j${i}`);
    registry.addCommand(1, id, "j0");
    registry.settle(1, id, "ok");
    const { commands } = records[0];
    expect(commands.joined).toHaveLength(255);
    expect(commands.joined).not.toContain("j0");
    expect(commands.started).toEqual(["j0"]);
    expect(commands.droppedCommands).toBe(1);
  });

  it("counts a dropped joined id that is then started as started too", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    for (let i = 0; i < 257; i++) registry.addJoined(1, id, `j${i}`);
    registry.addCommand(1, id, "j256");
    registry.settle(1, id, "ok");
    const { commands } = records[0];
    expect(commands.joined).not.toContain("j256");
    expect(commands.started).toEqual(["j256"]);
    expect(commands.droppedCommands).toBe(1);
  });

  it("saturates counters at Number.MAX_SAFE_INTEGER", () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(saturatingIncrement(0)).toBe(1);
    expect(saturatingIncrement(max - 1)).toBe(max);
    expect(saturatingIncrement(max)).toBe(max);
  });

  it("leaves droppedCommands out under the cap", () => {
    const { registry, records, openOp } = harness();
    const id = openOp();
    registry.addCommand(1, id, "a");
    registry.settle(1, id, "ok");
    expect(records[0].commands).not.toHaveProperty("droppedCommands");
  });
});

describe("overlaps", () => {
  it("is absent from emitted records", () => {
    const { registry, records, advance, openOp } = harness();
    registry.settle(1, openOp(), "ok");
    registry.supersede(1, openOp(), openOp());
    advance(1000);
    expect(records).toHaveLength(3);
    for (const r of records) expect(r).not.toHaveProperty("overlaps");
  });
});

describe("marks", () => {
  it("marks firstVisible once, clamped to [start, now]", () => {
    const { registry, records, advance, openOp } = harness();
    const early = openOp();
    const late = openOp();
    advance(50);
    registry.markFirstVisible(1, early, 10, false);
    registry.markFirstVisible(1, early, 1020, true);
    registry.markFirstVisible(1, late, 99_999, false);
    registry.settle(1, early, "ok", 5);
    registry.settle(1, late, "ok", 99_999);
    expect(records[0].marks).toEqual({
      start: 1000,
      firstVisible: 1000,
      settled: 1000,
    });
    expect(records[0]).not.toHaveProperty("firstVisibleFallback");
    expect(records[1].marks).toEqual({
      start: 1000,
      firstVisible: 1050,
      settled: 1050,
    });
  });

  it("clears firstVisible on supersede", () => {
    const { registry, records, advance, openOp } = harness();
    const id = openOp();
    advance(5);
    registry.markFirstVisible(1, id, 1003, true);
    registry.supersede(1, id, openOp());
    expect(records[0].marks).toEqual({ start: 1000, settled: 1005 });
    expect(records[0]).not.toHaveProperty("firstVisibleFallback");
  });

  it("keeps owns for 10 s after settle", () => {
    const { registry, advance, openOp } = harness();
    const id = openOp();
    registry.settle(1, id, "ok");
    advance(10_000);
    expect(registry.owns(1, id)).toBe(true);
    expect(registry.owns(2, id)).toBe(false);
    advance(1);
    expect(registry.owns(1, id)).toBe(false);
  });
});
