// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { NOOP_OPERATION, openOperation } from "../operation";

import type { StepName } from "@shared/observabilityOperations";

// No step names are listed yet, so the step timer is tested with stand-ins.
const STEP_A = "stepA" as StepName;
const STEP_B = "stepB" as StepName;
const STEP_C = "stepC" as StepName;

function makeDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let mockOpen: ReturnType<typeof vi.fn>;
let mockRecord: ReturnType<typeof vi.fn>;

function installApi(api: Record<string, unknown> | undefined) {
  (window as unknown as { api: unknown }).api = api;
}

function sent() {
  return mockRecord.mock.calls.map(([payload]) => payload);
}

function keyOfOpen(index: number): string {
  return mockOpen.mock.calls[index][0].key;
}

async function flush() {
  await new Promise((r) => setTimeout(r, 0));
}

const KEY_PATTERN = /^[0-9A-Za-z_-]{1,64}$/;

beforeEach(() => {
  vi.useRealTimers();
  mockOpen = vi.fn().mockResolvedValue(true);
  mockRecord = vi.fn();
  installApi({
    openObservabilityOperation: mockOpen,
    recordObservability: mockRecord,
  });
});

describe("openOperation", () => {
  it("opens with its key, kind and trigger", () => {
    const op = openOperation("selectFile", "user", { metaKinds: ["lock"] });

    expect(op.kind).toBe("selectFile");
    expect(mockOpen).toHaveBeenCalledWith({
      key: op.id(),
      kind: "selectFile",
      trigger: "user",
      metaKinds: ["lock"],
    });
  });

  it("has a 22-character base64url key, unique across opens", () => {
    const keys = Array.from({ length: 50 }, () =>
      openOperation("sync", "user").id()
    );

    for (const key of keys) {
      expect(key).toHaveLength(22);
      expect(key).toMatch(KEY_PATTERN);
    }
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("knows its id synchronously, before the open resolves", () => {
    mockOpen.mockReturnValue(new Promise(() => undefined));
    const op = openOperation("sync", "user");

    expect(op.id()).toBe(keyOfOpen(0));
  });

  it("passes the cause's key", () => {
    const cause = openOperation("sync", "user");
    openOperation("backgroundRefresh", "postWrite", { cause });

    expect(mockOpen).toHaveBeenLastCalledWith({
      key: expect.any(String),
      kind: "backgroundRefresh",
      trigger: "postWrite",
      cause: cause.id(),
    });
    expect(keyOfOpen(1)).not.toBe(cause.id());
  });

  it("omits the cause when the cause is inert", () => {
    openOperation("backgroundRefresh", "postWrite", { cause: NOOP_OPERATION });

    expect(mockOpen.mock.calls[0][0]).not.toHaveProperty("cause");
  });

  it("sends records immediately with the key, after the open", () => {
    const order: string[] = [];
    mockOpen.mockImplementation(() => {
      order.push("open");
      return new Promise(() => undefined);
    });
    mockRecord.mockImplementation((payload: { kind: string }) => {
      order.push(payload.kind);
    });
    const op = openOperation("expandFolder", "user");

    op.joined("cmd-1");
    op.cached();

    expect(order).toEqual(["open", "operationJoined", "operationCached"]);
    expect(sent()).toEqual([
      {
        kind: "operationJoined",
        operationId: keyOfOpen(0),
        commandId: "cmd-1",
      },
      { kind: "operationCached", operationId: keyOfOpen(0) },
    ]);
  });

  it.each([
    ["resolves false", () => Promise.resolve(false)],
    ["rejects", () => Promise.reject(new Error("down"))],
  ])("goes inert when the open %s", async (_label, result) => {
    const deferred = makeDeferred<void>();
    mockOpen.mockImplementation(() => deferred.promise.then(result));
    const op = openOperation("sync", "user");
    op.joined("cmd-1");
    expect(mockRecord).toHaveBeenCalledTimes(1);

    deferred.resolve();
    await flush();

    expect(op.id()).toBeUndefined();
    op.step(STEP_A, () => 1);
    await op.ipc("loadRepository", async () => "r");
    op.joined("cmd-2");
    op.cached();
    op.markFirstVisible();
    op.settle("ok");
    expect(mockRecord).toHaveBeenCalledTimes(1);
  });

  it("is inert and never throws when the API is missing", () => {
    installApi(undefined);
    const op = openOperation("sync", "user");

    expect(op.id()).toBeUndefined();
    expect(() => {
      op.step(STEP_B, () => 1);
      op.joined("cmd-1");
      op.cached();
      op.markFirstVisible();
      op.settle("ok");
    }).not.toThrow();
  });

  it("is inert when the bridge lacks the open call", () => {
    installApi({ recordObservability: mockRecord });
    const op = openOperation("sync", "user");

    op.settle("ok");

    expect(op.id()).toBeUndefined();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("swallows a throwing open or record", () => {
    installApi({
      openObservabilityOperation: () => {
        throw new Error("preload broke");
      },
      recordObservability: mockRecord,
    });
    const op = openOperation("sync", "user");
    expect(op.id()).toBeUndefined();

    mockRecord.mockImplementation(() => {
      throw new Error("send broke");
    });
    installApi({
      openObservabilityOperation: mockOpen,
      recordObservability: mockRecord,
    });
    const live = openOperation("sync", "user");
    expect(() => live.settle("ok")).not.toThrow();
    expect(mockRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "operationSettled",
        operationId: live.id(),
      })
    );
  });
});

describe("step", () => {
  it("times a sync step and returns its value", () => {
    const op = openOperation("selectFile", "user");

    expect(op.step(STEP_A, () => 42)).toBe(42);

    expect(sent()).toEqual([
      {
        kind: "operationStep",
        operationId: op.id(),
        step: {
          type: "step",
          name: STEP_A,
          durationMs: expect.any(Number),
          startOffsetMs: expect.any(Number),
        },
      },
    ]);
    const { step } = sent()[0];
    expect(step.durationMs).toBeGreaterThanOrEqual(0);
    expect(step.startOffsetMs).toBeGreaterThanOrEqual(0);
  });

  it("records and rethrows a sync throw", () => {
    const op = openOperation("selectFile", "user");
    const err = new Error("bad");

    expect(() =>
      op.step(STEP_B, () => {
        throw err;
      })
    ).toThrow(err);
    expect(sent()).toHaveLength(1);
  });

  it("times an async step until it settles and returns the same promise", async () => {
    const op = openOperation("selectFile", "user");
    const deferred = makeDeferred<string>();

    const returned = op.step(STEP_C, () => deferred.promise);

    expect(returned).toBe(deferred.promise);
    await Promise.resolve();
    expect(sent()).toHaveLength(0);
    deferred.resolve("done");
    await expect(returned).resolves.toBe("done");
    await Promise.resolve();
    expect(sent()).toEqual([
      expect.objectContaining({
        step: expect.objectContaining({ type: "step", name: STEP_C }),
      }),
    ]);
  });

  it("records a rejected async step without swallowing the rejection", async () => {
    const op = openOperation("selectFile", "user");
    const err = new Error("nope");

    const returned = op.step(STEP_C, () => Promise.reject(err));

    await expect(returned).rejects.toBe(err);
    await Promise.resolve();
    expect(sent()).toHaveLength(1);
  });
});

describe("ipc", () => {
  it("times a round trip with ok true", async () => {
    const op = openOperation("selectFile", "user");

    await expect(
      op.ipc("loadRepositoryFile", async () => "content")
    ).resolves.toBe("content");

    expect(sent()).toEqual([
      {
        kind: "operationStep",
        operationId: op.id(),
        step: {
          type: "ipc",
          channel: "loadRepositoryFile",
          durationMs: expect.any(Number),
          startOffsetMs: expect.any(Number),
          ok: true,
        },
      },
    ]);
  });

  it("records ok false and rethrows the rejection unchanged", async () => {
    const op = openOperation("selectFile", "user");
    const err = new Error("ipc failed");

    await expect(
      op.ipc("getRepositoryFs", () => Promise.reject(err))
    ).rejects.toBe(err);

    expect(sent()[0].step).toMatchObject({
      type: "ipc",
      channel: "getRepositoryFs",
      ok: false,
    });
  });
});

describe("marks and outcomes", () => {
  it("marks first visible once with its fallback flag", () => {
    const op = openOperation("selectFile", "user");

    op.markFirstVisible(true);
    op.markFirstVisible(false);

    expect(sent()).toEqual([
      {
        kind: "operationFirstVisible",
        operationId: op.id(),
        at: expect.any(Number),
        fallback: true,
      },
    ]);
  });

  it("settles once and sends nothing afterwards", async () => {
    const op = openOperation("selectFile", "user");

    op.settle("error");
    op.settle("ok");
    op.markFirstVisible();
    op.joined("cmd-1");
    op.cached();
    op.step(STEP_A, () => 1);
    op.supersededBy(openOperation("selectFile", "user"));
    await flush();

    expect(sent()).toEqual([
      {
        kind: "operationSettled",
        operationId: op.id(),
        outcome: "error",
        at: expect.any(Number),
      },
    ]);
  });

  it("sends a settle made before the open resolves", () => {
    mockOpen.mockReturnValue(new Promise(() => undefined));
    const op = openOperation("selectFile", "user");

    op.settle("cancelled");
    op.cached();

    expect(sent()).toEqual([
      expect.objectContaining({
        kind: "operationSettled",
        operationId: op.id(),
        outcome: "cancelled",
      }),
    ]);
  });

  it("sends superseded at once with the other's key, once, and nothing after", () => {
    const older = openOperation("selectFile", "user");
    const newer = openOperation("selectFile", "user");

    older.supersededBy(newer);
    older.supersededBy(newer);
    older.settle("ok");
    older.markFirstVisible();

    expect(sent()).toEqual([
      {
        kind: "operationSuperseded",
        operationId: older.id(),
        by: newer.id(),
      },
    ]);
    expect(newer.id()).toBe(keyOfOpen(1));
  });

  it("sends no supersession when the other is inert", () => {
    const older = openOperation("selectFile", "user");

    older.supersededBy(NOOP_OPERATION);

    expect(older.isDone()).toBe(true);
    expect(mockRecord).not.toHaveBeenCalled();
  });
});

describe("NOOP_OPERATION", () => {
  it("is inert", async () => {
    expect(NOOP_OPERATION.id()).toBeUndefined();
    expect(NOOP_OPERATION.step(STEP_A, () => "v")).toBe("v");
    await expect(
      NOOP_OPERATION.ipc("loadRepository", async () => "r")
    ).resolves.toBe("r");
    NOOP_OPERATION.settle("ok");

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("has inert done and visibility state", async () => {
    NOOP_OPERATION.settleWhenVisible("ok");
    NOOP_OPERATION.settleWhenVisible("error");

    expect(NOOP_OPERATION.isDone()).toBe(false);
    await expect(NOOP_OPERATION.whenFirstVisible()).resolves.toBe(false);
    expect(mockRecord).not.toHaveBeenCalled();
  });
});

function settledRecords() {
  return sent().filter(
    (payload: { kind: string }) => payload.kind === "operationSettled"
  );
}

describe("isDone", () => {
  it("is false until settled", () => {
    const op = openOperation("selectFile", "user");

    op.markFirstVisible();
    expect(op.isDone()).toBe(false);
    op.settle("ok");
    expect(op.isDone()).toBe(true);
  });

  it("is true once superseded", () => {
    const op = openOperation("selectFile", "user");

    op.supersededBy(openOperation("selectFile", "user"));

    expect(op.isDone()).toBe(true);
  });
});

describe("whenFirstVisible", () => {
  it("resolves true when the mark runs", async () => {
    const op = openOperation("selectFile", "user");
    const visible = op.whenFirstVisible();

    op.markFirstVisible();

    await expect(visible).resolves.toBe(true);
    await expect(op.whenFirstVisible()).resolves.toBe(true);
  });

  it("resolves false when the handle settles first", async () => {
    const op = openOperation("selectFile", "user");
    const visible = op.whenFirstVisible();

    op.settle("ok");
    op.markFirstVisible();

    await expect(visible).resolves.toBe(false);
    await expect(op.whenFirstVisible()).resolves.toBe(false);
  });

  it("resolves false when the handle is superseded first", async () => {
    const op = openOperation("selectFile", "user");
    const visible = op.whenFirstVisible();

    op.supersededBy(openOperation("selectFile", "user"));

    await expect(visible).resolves.toBe(false);
  });
});

describe("settleWhenVisible", () => {
  it("waits for the first-visible mark and settles right after it", () => {
    const op = openOperation("selectFile", "user");

    op.settleWhenVisible("ok");
    expect(op.isDone()).toBe(false);
    expect(settledRecords()).toEqual([]);

    op.markFirstVisible();

    expect(op.isDone()).toBe(true);
    expect(sent()).toEqual([
      expect.objectContaining({ kind: "operationFirstVisible" }),
      expect.objectContaining({ kind: "operationSettled", outcome: "ok" }),
    ]);
  });

  it("settles immediately when the mark already ran", () => {
    const op = openOperation("selectFile", "user");

    op.markFirstVisible();
    op.settleWhenVisible("ok");

    expect(op.isDone()).toBe(true);
    expect(settledRecords()).toHaveLength(1);
  });

  it("settles at the timeout without a first-visible mark", async () => {
    vi.useFakeTimers();
    const op = openOperation("selectFile", "user");
    await vi.advanceTimersByTimeAsync(0);

    op.settleWhenVisible("ok", 1000);
    await vi.advanceTimersByTimeAsync(999);
    expect(op.isDone()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(op.isDone()).toBe(true);
    expect(settledRecords()).toEqual([
      expect.objectContaining({ outcome: "ok" }),
    ]);
  });

  it("defaults the timeout to 5000 ms", async () => {
    vi.useFakeTimers();
    const op = openOperation("selectFile", "user");

    op.settleWhenVisible("ok");
    await vi.advanceTimersByTimeAsync(4999);
    expect(op.isDone()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(op.isDone()).toBe(true);
  });

  it.each(["error", "cancelled"] as const)(
    "settles %s immediately",
    (outcome) => {
      const op = openOperation("selectFile", "user");

      op.settleWhenVisible(outcome);

      expect(op.isDone()).toBe(true);
      expect(settledRecords()).toEqual([expect.objectContaining({ outcome })]);
    }
  );

  it("is idempotent and a no-op once done", async () => {
    vi.useFakeTimers();
    const op = openOperation("selectFile", "user");
    await vi.advanceTimersByTimeAsync(0);

    op.settleWhenVisible("ok", 1000);
    op.settleWhenVisible("ok", 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(op.isDone()).toBe(false);

    op.markFirstVisible();
    op.settleWhenVisible("error");
    await vi.advanceTimersByTimeAsync(1000);

    expect(settledRecords()).toEqual([
      expect.objectContaining({ outcome: "ok" }),
    ]);
  });

  it("drops a pending timeout when settled directly", async () => {
    vi.useFakeTimers();
    const op = openOperation("selectFile", "user");
    await vi.advanceTimersByTimeAsync(0);

    op.settleWhenVisible("ok", 1000);
    op.settle("cancelled");
    await vi.advanceTimersByTimeAsync(1000);

    expect(settledRecords()).toEqual([
      expect.objectContaining({ outcome: "cancelled" }),
    ]);
  });
});
