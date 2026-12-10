// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { createCommandTimeline } from "../commandTimeline";
import { createHandleRegistry } from "../handleRegistry";

import type {
  CommandRecord,
  Lane,
  RevisionHistoryBurstRecord,
  SharedStoreUse,
  ViewScope,
} from "../types";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const ROOT = "/work/repo";
const SIBLING = "/work/sibling";
const OTHER = "/work/other";
const STORE = "/stores/shared";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Ctx {
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
  viewScope: ViewScope;
  sharedStore: SharedStoreUse;
}

function harness(
  opts: {
    emitThrows?: boolean;
    contexts?: Record<string, Ctx>;
    // A timer that still fires after it was cancelled, as a race at quit can.
    cancelIsNoop?: boolean;
  } = {}
) {
  let t = 1000;
  const timers: { at: number; fn: () => void; cancelled: boolean }[] = [];
  const records: (CommandRecord | RevisionHistoryBurstRecord)[] = [];
  const handles = createHandleRegistry();
  const stores: Record<string, string> = { [ROOT]: STORE, [SIBLING]: STORE };
  const timeline = createCommandTimeline({
    emit(record) {
      if (opts.emitThrows) throw new Error("sink down");
      records.push(record);
    },
    now: () => t,
    nowIso: () => "2026-11-24T00:00:00.000Z",
    context: (root) =>
      (root && opts.contexts?.[root]) || {
        viewScope: "unknown",
        sharedStore: "unknown",
      },
    sharedStorePathOf: (root) => (root ? stores[root] : undefined),
    handles,
    schedule(fn, ms) {
      const timer = { at: t + ms, fn, cancelled: false };
      timers.push(timer);
      return () => {
        if (!opts.cancelIsNoop) timer.cancelled = true;
      };
    },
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

  function start(
    id: string,
    over: Partial<{
      command: string;
      lane: Lane;
      repositoryRoot: string;
      enqueuedAt: unknown;
      requestedAt: unknown;
      operationId: string;
      senderId: number;
    }> = {}
  ) {
    return timeline.start(id, {
      command: "repositoryStatus",
      lane: "in-process",
      correlationId: `corr-${id}`,
      repositoryRoot: ROOT,
      receivedAt: t,
      ...over,
    });
  }

  const commands = () =>
    records.filter((r): r is CommandRecord => r.kind === "command");
  const bursts = () =>
    records.filter(
      (r): r is RevisionHistoryBurstRecord => r.kind === "revisionHistoryBurst"
    );

  return {
    timeline,
    handles,
    records,
    commands,
    bursts,
    advance,
    start,
    now: () => t,
  };
}

function ev(tag: LoreEventTag, data: object = {}): LoreEvent {
  return { tag, data } as unknown as LoreEvent;
}

function complete(status = 0, errorCode = 0, message = ""): LoreEvent {
  return ev(LoreEventTag.COMPLETE, { status, error: { errorCode, message } });
}

function lockWait(lockPath: string): LoreEvent {
  return ev(LoreEventTag.LOG, {
    level: LoreLogLevel.WARN,
    category: 0,
    timestamp: 0,
    location: "lore_base::fs::lock",
    message: `Still waiting for lock "${lockPath}" held by another process after 5 seconds`,
  });
}

describe("renderer marks", () => {
  it("keeps finite marks and computes queueMs and ipcMs", () => {
    const h = harness();
    h.start("a", { enqueuedAt: 900, requestedAt: 950 });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r.marks).toMatchObject({
      enqueued: 900,
      requested: 950,
      received: 1000,
    });
    expect(r.phases.queueMs).toBe(50);
    expect(r.phases.ipcMs).toBe(50);
  });

  it.each([NaN, Infinity, -Infinity, "950", null, undefined])(
    "drops a renderer mark of %s",
    (bad) => {
      const h = harness();
      h.start("a", { enqueuedAt: bad, requestedAt: bad });
      h.timeline.end("a", { status: 0, cancelled: false });
      h.timeline.handled("a", bad);
      h.advance(2000);

      const [r] = h.commands();
      expect(r.marks.enqueued).toBeUndefined();
      expect(r.marks.requested).toBeUndefined();
      expect(r.marks.handled).toBeUndefined();
      expect(r.phases.queueMs).toBeUndefined();
      expect(r.phases.ipcMs).toBeUndefined();
    }
  );

  it("leaves enqueued absent when only requested is present", () => {
    const h = harness();
    h.start("a", { requestedAt: 990 });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(2000);

    const [r] = h.commands();
    expect("enqueued" in r.marks).toBe(false);
    expect(r.marks.requested).toBe(990);
    expect(r.phases.queueMs).toBeUndefined();
    expect(r.phases.ipcMs).toBe(10);
  });

  it("clamps renderer marks to received and handled to delivered", () => {
    const h = harness();
    h.start("a", { enqueuedAt: 5000, requestedAt: 4000 });
    h.timeline.mark("a", "dispatched");
    h.advance(100);
    h.timeline.event("a", complete());
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(10);
    h.timeline.mark("a", "delivered");
    h.timeline.handled("a", 0);

    const [r] = h.commands();
    expect(r.marks.enqueued).toBe(1000);
    expect(r.marks.requested).toBe(1000);
    expect(r.marks.handled).toBe(r.marks.delivered);
    for (const value of Object.values(r.phases)) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(r.phases.handlingMs).toBe(0);
  });

  it("clamps handled to completed when nothing was delivered", () => {
    const h = harness();
    h.start("a");
    h.advance(50);
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", 10);

    const [r] = h.commands();
    expect(r.marks.handled).toBe(1050);
  });

  it("never reports a negative phase when marks arrive out of order", () => {
    const h = harness();
    h.start("a", { enqueuedAt: 990, requestedAt: 980 });
    h.advance(5);
    h.timeline.mark("a", "delivered");
    h.advance(5);
    h.timeline.mark("a", "dispatched");
    h.timeline.event("a", complete());
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    for (const value of Object.values(r.phases)) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(r.phases.queueMs).toBe(0);
    expect(r.phases.deliveryMs).toBe(0);
  });
});

describe("lock wait", () => {
  it.each([
    [`${ROOT}/.lore/lock`, "repository"],
    [`${STORE}/index.lock`, "sharedStore"],
    ["/elsewhere/lock", "unknown"],
  ])("classifies a lock at %s as %s", (lockPath, kind) => {
    const h = harness();
    h.start("a");
    h.timeline.mark("a", "dispatched");
    h.advance(5000);
    h.timeline.event("a", lockWait(lockPath));
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r.lockWaitWarned).toEqual({ atMs: 6000, lockKind: kind });
    const json = JSON.stringify(r);
    expect(json).not.toContain("/work");
    expect(json).not.toContain("/stores");
    expect(json).not.toContain("/elsewhere");
    expect(json).not.toContain("waiting");
  });

  it("ignores an unrelated LOG", () => {
    const h = harness();
    h.start("a");
    h.timeline.event(
      "a",
      ev(LoreEventTag.LOG, {
        level: LoreLogLevel.WARN,
        location: "lore::other",
        message: `Still waiting for lock "${ROOT}/x"`,
      })
    );
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(2000);

    expect(h.commands()[0].lockWaitWarned).toBeUndefined();
  });
});

describe("lock-holder candidates", () => {
  function scene() {
    const h = harness();
    h.start("earlier", { command: "repositoryStatus" });
    h.timeline.mark("earlier", "dispatched");
    h.start("siblingCmd", { command: "branchList", repositoryRoot: SIBLING });
    h.timeline.mark("siblingCmd", "dispatched");
    h.start("otherRepo", { command: "fileHistory", repositoryRoot: OTHER });
    h.timeline.mark("otherRepo", "dispatched");
    h.start("cancelled", { command: "fileDiff", lane: "shared-worker" });
    h.timeline.mark("cancelled", "dispatched");
    h.timeline.cancelRequested("cancelled");
    h.handles.add({
      handleId: 7,
      kind: "store",
      repositoryRoot: ROOT,
      command: "storageOpen",
      lane: "in-process",
      openedAt: 900,
    });
    h.handles.add({
      handleId: 8,
      kind: "tree",
      repositoryRoot: OTHER,
      command: "revisionTreeLoad",
      lane: "in-process",
      openedAt: 900,
    });
    h.advance(1000);
    const selfId = h.start("self", {
      command: "fileStage",
      lane: "dedicated-worker",
    });
    h.timeline.mark("self", "dispatched");
    h.advance(1000);
    h.start("later", { command: "branchList" });
    h.timeline.mark("later", "dispatched");
    h.advance(4000);
    const self = () => h.commands().find((c) => c.commandId === selfId);
    return { ...h, self };
  }

  const expected = [
    {
      kind: "command",
      command: "repositoryStatus",
      lane: "in-process",
      ageMs: 6000,
    },
    { kind: "command", command: "branchList", lane: "in-process", ageMs: 6000 },
    {
      kind: "cancelledCall",
      command: "fileDiff",
      lane: "shared-worker",
      ageMs: 6000,
    },
    {
      kind: "storeHandle",
      command: "storageOpen",
      lane: "in-process",
      ageMs: 6100,
    },
  ];

  it("lists earlier commands, open handles and cancelled shared-worker calls on the same root or store", () => {
    const h = scene();
    h.timeline.event("self", lockWait(`${ROOT}/.lore/lock`));
    h.timeline.end("self", { status: 0, cancelled: false });
    h.timeline.handled("self", h.now());

    const r = h.self();
    expect(r?.lockHolderCandidates).toEqual(expected);
    expect(
      r?.lockHolderCandidates?.some((c) => c.command === "fileStage")
    ).toBe(false);
  });

  it("is captured by a lock error at end", () => {
    const h = scene();
    h.timeline.event("self", complete(1, 3, "repository lock is held"));
    h.timeline.end("self", { status: 1, cancelled: false });
    h.timeline.handled("self", h.now());

    const r = h.self();
    expect(r?.lockWaitWarned).toBeUndefined();
    expect(r?.lockHolderCandidates).toEqual(expected);
    expect(JSON.stringify(r)).not.toContain("is held");
  });

  it("is not captured for a failure that names no lock", () => {
    const h = scene();
    h.timeline.event("self", complete(1, 3, "bad argument"));
    h.timeline.end("self", { status: 1, cancelled: false });
    h.timeline.handled("self", h.now());

    const r = h.self();
    expect(r?.lockHolderCandidates).toBeUndefined();
  });

  it("drops a cancelled call once its end arrives", () => {
    const h = scene();
    h.timeline.end("cancelled", { status: 0, cancelled: true });
    h.timeline.event("self", lockWait(`${ROOT}/.lore/lock`));
    h.timeline.end("self", { status: 0, cancelled: false });
    h.timeline.handled("self", h.now());

    const r = h.self();
    expect(r?.lockHolderCandidates?.map((c) => c.kind)).toEqual([
      "command",
      "command",
      "storeHandle",
    ]);
  });
});

describe("operation id", () => {
  it("carries the id given at start, and null without one", () => {
    const h = harness();
    h.start("a", { operationId: "op-1" });
    h.start("b");
    for (const id of ["a", "b"]) {
      h.timeline.end(id, { status: 0, cancelled: false, refused: true });
    }
    expect(h.commands().map((r) => r.operationId)).toEqual(["op-1", null]);
  });

  it("names the operation on a burst whose members all share it", () => {
    const h = harness();
    for (const id of ["a", "b", "c"]) {
      h.start(id, { command: "revisionHistory", operationId: "op-1" });
    }
    for (const id of ["a", "b", "c"]) {
      h.timeline.end(id, { status: 0, cancelled: false });
    }
    h.advance(500);
    expect(h.bursts()[0].operationId).toBe("op-1");
  });

  it("names no operation on a burst with mixed or missing ids", () => {
    const h = harness();
    h.start("a", { command: "revisionHistory", operationId: "op-1" });
    h.start("b", { command: "revisionHistory", operationId: "op-2" });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.end("b", { status: 0, cancelled: false });
    h.advance(600);
    h.start("c", { command: "revisionHistory", operationId: "op-1" });
    h.start("d", { command: "revisionHistory" });
    h.timeline.end("c", { status: 0, cancelled: false });
    h.timeline.end("d", { status: 0, cancelled: false });
    h.advance(600);

    expect(h.bursts()).toHaveLength(2);
    for (const b of h.bursts()) expect(b).not.toHaveProperty("operationId");
  });

  it.each([
    ["too long", "a".repeat(65)],
    ["not opaque", "op 1"],
    ["empty", ""],
  ])("records no malformed id (%s)", (_label, malformed) => {
    const h = harness();
    h.start("a", { operationId: malformed });
    h.timeline.end("a", { status: 0, cancelled: false, refused: true });

    expect(h.commands()[0].operationId).toBeNull();
  });
});

describe("recordIdFor", () => {
  it("resolves only for the sender that started the command", () => {
    const h = harness();
    const minted = h.start("a", { senderId: 1 });

    expect(h.timeline.recordIdFor(1, "a")).toBe(minted);
    expect(h.timeline.recordIdFor("1", "a")).toBe(minted);
    expect(h.timeline.recordIdFor(2, "a")).toBeUndefined();
    expect(h.timeline.recordIdFor(1, "unknown")).toBeUndefined();
    expect(h.timeline.recordIdFor(1, "__proto__")).toBeUndefined();
  });

  it("knows no command started without a sender", () => {
    const h = harness();
    h.start("a");

    expect(h.timeline.recordIdFor(1, "a")).toBeUndefined();
  });

  it("still resolves after the command has ended and emitted", () => {
    const h = harness();
    const minted = h.start("a", { senderId: 1 });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(h.commands()).toHaveLength(1);
    expect(h.timeline.recordIdFor(1, "a")).toBe(minted);
  });

  it("follows a reused renderer id to its latest command", () => {
    const h = harness();
    h.start("a", { senderId: 1 });
    h.timeline.end("a", { status: 0, cancelled: false, refused: true });
    const second = h.start("a", { senderId: 2 });

    expect(h.timeline.recordIdFor(1, "a")).toBeUndefined();
    expect(h.timeline.recordIdFor(2, "a")).toBe(second);
  });

  it("forgets the oldest command beyond 1,024", () => {
    const h = harness();
    const minted: Array<string | undefined> = [];
    for (let i = 0; i <= 1024; i++) {
      minted.push(h.start(`c${i}`, { senderId: 1 }));
    }

    expect(h.timeline.recordIdFor(1, "c0")).toBeUndefined();
    expect(h.timeline.recordIdFor(1, "c1")).toBe(minted[1]);
    expect(h.timeline.recordIdFor(1, "c1024")).toBe(minted[1024]);
  });

  it("is not evicted by its own older slot when an id is reused", () => {
    const h = harness();
    h.start("a", { senderId: 1 });
    h.timeline.end("a", { status: 0, cancelled: false, refused: true });
    const reused = h.start("a", { senderId: 1 });
    // The last of these overwrites the first "a"'s slot.
    for (let i = 2; i <= 1024; i++) h.start(`c${i}`, { senderId: 1 });

    expect(h.timeline.recordIdFor(1, "c2")).toBeDefined();
    expect(h.timeline.recordIdFor(1, "a")).toBe(reused);
  });
});

describe("bursts", () => {
  it("aggregates 50 concurrent revisionHistory commands into one record", () => {
    const h = harness();
    const id = (i: number) => `rh${i}`;
    for (let i = 1; i <= 30; i++) {
      h.start(id(i), { command: "revisionHistory", requestedAt: h.now() - i });
    }
    for (let i = 1; i <= 10; i++) {
      h.timeline.end(id(i), { status: 0, cancelled: false });
    }
    for (let i = 31; i <= 50; i++) {
      h.start(id(i), { command: "revisionHistory", requestedAt: h.now() - i });
    }
    h.advance(300);
    h.timeline.end(id(11), { status: 1, cancelled: false });
    h.timeline.end(id(12), { status: 0, cancelled: true });
    for (let i = 13; i <= 50; i++) {
      h.timeline.end(id(i), { status: 0, cancelled: false });
    }
    h.advance(499);
    expect(h.records).toHaveLength(0);
    h.advance(1);

    expect(h.commands()).toHaveLength(0);
    expect(h.bursts()).toHaveLength(1);
    const [b] = h.bursts();
    expect(b.count).toBe(50);
    expect(b.peakConcurrency).toBe(40);
    expect(b.durationMs).toBe(300);
    expect(b.phases.ipcMs).toEqual({ p50: 25, p95: 48, max: 50 });
    expect(b.errors).toBe(1);
    expect(b.cancelled).toBe(1);
    expect(b.files).toBe("unknown");
  });

  it("emits two records for bursts separated by more than the idle time", () => {
    const h = harness();
    h.start("a", { command: "revisionHistory" });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(600);
    h.start("b", { command: "revisionHistory" });
    h.timeline.end("b", { status: 0, cancelled: false });
    h.advance(600);

    expect(h.bursts().map((b) => b.count)).toEqual([1, 1]);
  });

  it("keeps one burst when a new member starts within the idle time", () => {
    const h = harness();
    h.start("a", { command: "revisionHistory" });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(300);
    h.start("b", { command: "revisionHistory" });
    h.timeline.end("b", { status: 0, cancelled: false });
    h.advance(600);

    expect(h.bursts().map((b) => b.count)).toEqual([2]);
  });

  it("uses the buckets of the first member", () => {
    const h = harness({
      contexts: {
        [ROOT]: {
          fileCount: 10,
          headRevision: 10,
          branchCount: 500,
          viewScope: "full",
          sharedStore: "no",
        },
      },
    });
    h.start("a", { command: "revisionHistory" });
    h.start("b", { command: "revisionHistory", repositoryRoot: OTHER });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.end("b", { status: 0, cancelled: false });
    h.advance(500);

    expect(h.bursts()[0]).toMatchObject({
      files: "<1k",
      revisions: "<1k",
      branches: "100-1k",
    });
  });
});

describe("record fields", () => {
  const contexts: Record<string, Ctx> = {
    [ROOT]: {
      fileCount: 5000,
      headRevision: 200_000,
      branchCount: 50,
      viewScope: "partial",
      sharedStore: "yes",
    },
  };

  it("carries identity, lane, counts, buckets and status", () => {
    const h = harness({ contexts });
    h.start("other");
    h.start("a", { lane: "shared-worker" });
    h.timeline.mark("a", "dispatched");
    h.timeline.event("a", ev(LoreEventTag.PROGRESS));
    h.timeline.event("a", ev(LoreEventTag.METADATA));
    h.timeline.event("a", complete(4, 3));
    h.timeline.end("a", { status: 4, cancelled: true });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r).toMatchObject({
      kind: "command",
      schemaVersion: 1,
      timestamp: "2026-11-24T00:00:00.000Z",
      commandId: expect.any(String),
      correlationId: "corr-a",
      operationId: null,
      command: "repositoryStatus",
      lane: "shared-worker",
      eventCount: 3,
      inFlightAtDispatch: 1,
      files: "1k-10k",
      revisions: ">100k",
      branches: "10-100",
      viewScope: "partial",
      sharedStore: "yes",
      cache: "cold",
      status: 4,
      errorCode: "INVALID_ARGUMENTS",
      cancelled: true,
    });
    expect(r.commandId).toMatch(UUID);
    expect(r.marks.firstEvent).toBe(1000);
    expect(r.refused).toBeUndefined();
  });

  it("reports unknown buckets when the context has no counts", () => {
    const h = harness();
    h.start("a", { repositoryRoot: OTHER });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(2000);

    expect(h.commands()[0]).toMatchObject({
      files: "unknown",
      revisions: "unknown",
      branches: "unknown",
      viewScope: "unknown",
      sharedStore: "unknown",
    });
    expect(h.commands()[0].errorCode).toBeUndefined();
  });

  it("is cold on the first run per command and repository, then warm", () => {
    const h = harness();
    for (const [id, root] of [
      ["a", ROOT],
      ["b", ROOT],
      ["c", OTHER],
    ]) {
      h.start(id, { repositoryRoot: root });
      h.timeline.end(id, { status: 0, cancelled: false });
      h.timeline.handled(id, h.now());
    }
    h.start("d", { command: "branchList" });
    h.timeline.end("d", { status: 0, cancelled: false });
    h.timeline.handled("d", h.now());

    expect(h.commands().map((r) => r.cache)).toEqual([
      "cold",
      "warm",
      "cold",
      "cold",
    ]);
  });
});

describe("write phases", () => {
  it("pairs Begin and End into phases", () => {
    const h = harness();
    h.start("a", { command: "revisionSync" });
    h.timeline.event("a", ev(LoreEventTag.REVISION_RESTORE_SYNC_BEGIN));
    h.advance(40);
    h.timeline.event("a", ev(LoreEventTag.REVISION_RESTORE_SYNC_END));
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(h.commands()[0].writePhases).toEqual([
      { name: "revision_restore_sync", durationMs: 40 },
    ]);
  });

  it("sums repeated push fragments into one phase", () => {
    const h = harness();
    h.start("a", { command: "branchPush" });
    for (const ms of [10, 20, 30]) {
      h.timeline.event("a", ev(LoreEventTag.BRANCH_PUSH_FRAGMENT_BEGIN));
      h.advance(ms);
      h.timeline.event("a", ev(LoreEventTag.BRANCH_PUSH_FRAGMENT_END));
      h.advance(5);
    }
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(h.commands()[0].writePhases).toEqual([
      { name: "branch_push_fragment", durationMs: 60 },
    ]);
  });

  it("ignores Begin and End on a command that is not a write", () => {
    const h = harness();
    h.start("a", { command: "repositoryStatus" });
    h.timeline.event("a", ev(LoreEventTag.FILE_STAGE_BEGIN));
    h.advance(10);
    h.timeline.event("a", ev(LoreEventTag.FILE_STAGE_END));
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(h.commands()[0].writePhases).toEqual([]);
  });

  it("never turns a progress or unrelated tag into a phase", () => {
    const h = harness();
    h.start("a", { command: "fileStage" });
    h.timeline.event("a", ev(LoreEventTag.PROGRESS));
    h.timeline.event("a", ev(LoreEventTag.STORAGE_OPENED));
    h.timeline.event("a", ev(LoreEventTag.FILE_STAGE_END));
    h.advance(10);
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r.writePhases).toEqual([]);
    expect(r.eventCount).toBe(3);
  });
});

describe("clone dialog", () => {
  it("reports dialog time as dialogMs and excludes it from policyMs", () => {
    const h = harness();
    h.start("a", { command: "repositoryClone" });
    h.advance(5);
    h.timeline.mark("a", "dialogStart");
    h.advance(3000);
    h.timeline.mark("a", "dialogEnd");
    h.advance(7);
    h.timeline.mark("a", "dispatched");
    h.advance(100);
    h.timeline.event("a", complete());
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r.phases.dialogMs).toBe(3000);
    expect(r.phases.policyMs).toBe(12);
    expect(r.phases.loreMs).toBe(100);
  });
});

describe("emission", () => {
  it("emits exactly one record after handled", () => {
    const h = harness();
    h.start("a");
    h.timeline.mark("a", "dispatched");
    h.timeline.event("a", complete());
    h.timeline.end("a", { status: 0, cancelled: false });
    expect(h.records).toHaveLength(0);
    h.timeline.handled("a", h.now());
    expect(h.records).toHaveLength(1);
    h.timeline.handled("a", h.now());
    h.advance(5000);
    expect(h.records).toHaveLength(1);
    expect(h.timeline.inFlightCount()).toBe(0);
  });

  it("emits once after the handled timeout, ignoring a late handled", () => {
    const h = harness();
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(1999);
    expect(h.records).toHaveLength(0);
    h.advance(1);
    expect(h.records).toHaveLength(1);
    expect(h.commands()[0].marks.handled).toBeUndefined();
    h.timeline.handled("a", h.now());
    expect(h.records).toHaveLength(1);
  });

  it("emits a refused command at once, with no dispatch phases", () => {
    const h = harness();
    h.start("a", { requestedAt: 990 });
    h.timeline.mark("a", "delivered");
    h.timeline.end("a", { status: 1, cancelled: false, refused: true });

    const [r] = h.commands();
    expect(r.refused).toBe(true);
    expect(Object.keys(r.phases)).toEqual(["ipcMs"]);
  });

  it("ignores unknown command ids", () => {
    const h = harness();
    expect(() => {
      h.timeline.mark("nope", "dispatched");
      h.timeline.event("nope", complete());
      h.timeline.cancelRequested("nope");
      h.timeline.end("nope", { status: 0, cancelled: false });
      h.timeline.handled("nope", 1);
    }).not.toThrow();
    h.advance(5000);
    expect(h.records).toHaveLength(0);
  });

  it("does not propagate a throwing emit", () => {
    const h = harness({ emitThrows: true });
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });
    expect(() => h.timeline.handled("a", h.now())).not.toThrow();
    h.start("b", { command: "revisionHistory" });
    h.timeline.end("b", { status: 0, cancelled: false });
    expect(() => h.advance(1000)).not.toThrow();
    expect(h.timeline.inFlightCount()).toBe(0);
  });

  it("counts in-flight commands", () => {
    const h = harness();
    h.start("a");
    h.start("b");
    expect(h.timeline.inFlightCount()).toBe(2);
    h.timeline.end("a", { status: 0, cancelled: false });
    expect(h.timeline.inFlightCount()).toBe(1);
  });
});

describe("flush at quit", () => {
  it("emits an ended command still waiting for handled, once", () => {
    const h = harness();
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(500);

    h.timeline.flush();

    expect(h.commands()).toHaveLength(1);
    expect(h.commands()[0].marks.handled).toBeUndefined();
    h.timeline.handled("a", h.now());
    h.advance(5000);
    expect(h.commands()).toHaveLength(1);
  });

  it("does not emit again when the wait timer fires after the flush", () => {
    const h = harness({ cancelIsNoop: true });
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });

    h.timeline.flush();
    h.advance(5000);

    expect(h.commands()).toHaveLength(1);
  });

  it("emits an idle burst that has not closed yet, once", () => {
    const h = harness({ cancelIsNoop: true });
    h.start("rh1", { command: "revisionHistory" });
    h.start("rh2", { command: "revisionHistory" });
    h.timeline.end("rh1", { status: 0, cancelled: false });
    h.timeline.end("rh2", { status: 1, cancelled: false });

    h.timeline.flush();
    h.advance(5000);

    expect(h.bursts()).toHaveLength(1);
    expect(h.bursts()[0]).toMatchObject({ count: 2, errors: 1 });
  });

  it("leaves running commands and bursts with running members out", () => {
    const h = harness();
    h.start("running");
    h.start("rh1", { command: "revisionHistory" });
    h.start("rh2", { command: "revisionHistory" });
    h.timeline.end("rh1", { status: 0, cancelled: false });

    h.timeline.flush();

    expect(h.records).toHaveLength(0);
    expect(h.timeline.inFlightCount()).toBe(2);
  });

  it("does not propagate a throwing emit", () => {
    const h = harness({ emitThrows: true });
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });
    h.start("rh", { command: "revisionHistory" });
    h.timeline.end("rh", { status: 0, cancelled: false });

    expect(() => h.timeline.flush()).not.toThrow();
  });
});

describe("bursts per repository", () => {
  const contexts: Record<string, Ctx> = {
    [ROOT]: {
      fileCount: 10,
      headRevision: 10,
      branchCount: 5,
      viewScope: "full",
      sharedStore: "no",
    },
    [OTHER]: {
      fileCount: 5000,
      headRevision: 200_000,
      branchCount: 50,
      viewScope: "full",
      sharedStore: "no",
    },
  };

  it("keeps a burst per root when two roots interleave", () => {
    const h = harness({ contexts });
    h.start("a1", { command: "revisionHistory" });
    h.start("b1", { command: "revisionHistory", repositoryRoot: OTHER });
    h.start("a2", { command: "revisionHistory" });
    h.start("b2", { command: "revisionHistory", repositoryRoot: OTHER });
    h.start("a3", { command: "revisionHistory" });
    for (const id of ["a1", "b1", "a2", "b2", "a3"]) {
      h.timeline.end(id, { status: 0, cancelled: false });
    }
    h.advance(500);

    const bursts = h.bursts();
    expect(bursts).toHaveLength(2);
    expect(bursts.find((b) => b.count === 3)).toMatchObject({
      files: "<1k",
      revisions: "<1k",
      branches: "<10",
    });
    expect(bursts.find((b) => b.count === 2)).toMatchObject({
      files: "1k-10k",
      revisions: ">100k",
      branches: "10-100",
    });
  });

  it("closes each burst on its own idle time", () => {
    const h = harness({ contexts });
    h.start("a", { command: "revisionHistory" });
    h.start("b", { command: "revisionHistory", repositoryRoot: OTHER });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.advance(500);
    expect(h.bursts().map((b) => b.files)).toEqual(["<1k"]);

    h.timeline.end("b", { status: 0, cancelled: false });
    h.advance(500);
    expect(h.bursts().map((b) => b.files)).toEqual(["<1k", "1k-10k"]);
  });

  it("puts a command with no root in a burst of its own", () => {
    const h = harness({ contexts });
    h.start("a", { command: "revisionHistory" });
    h.timeline.start("n", {
      command: "revisionHistory",
      lane: "revision-history-worker",
      correlationId: "corr-n",
      receivedAt: h.now(),
    });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.end("n", { status: 0, cancelled: false });
    h.advance(500);

    expect(h.bursts().map((b) => [b.count, b.files])).toEqual([
      [1, "<1k"],
      [1, "unknown"],
    ]);
  });
});

describe("command ids", () => {
  it("never writes the renderer's id, even when it is opaque-shaped", () => {
    const h = harness();
    const ids = ["secret-branch-name", "/work/repo/secret.txt", "x".repeat(65)];
    for (const id of ids) {
      h.start(id);
      h.timeline.end(id, { status: 0, cancelled: false });
      h.timeline.handled(id, h.now());
    }

    expect(h.commands()).toHaveLength(3);
    for (const r of h.commands()) {
      expect(r.commandId).toMatch(UUID);
      expect(ids).not.toContain(r.commandId);
      expect(r.marks.handled).toBe(h.now());
    }
  });

  it("returns the minted id and writes it for the entry's whole lifetime", () => {
    const h = harness();
    const id = h.start("a");
    h.advance(10);
    h.timeline.mark("a", "dispatched");
    h.timeline.mark("a", "delivered");
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(id).toMatch(UUID);
    expect(h.commands()).toHaveLength(1);
    expect(h.commands()[0]).toMatchObject({
      commandId: id,
      marks: { dispatched: 1010, delivered: 1010, handled: 1010 },
    });
  });

  it("mints a different id per command", () => {
    const h = harness();
    const a = h.start("a");
    const b = h.start("b");
    for (const id of ["a", "b"]) {
      h.timeline.end(id, { status: 0, cancelled: false });
      h.timeline.handled(id, h.now());
    }

    expect(a).not.toBe(b);
    expect(h.commands().map((r) => r.commandId)).toEqual([a, b]);
  });

  it("returns undefined for a duplicate start and keeps the first id", () => {
    const h = harness();
    const first = h.start("a");
    expect(h.start("a")).toBeUndefined();
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    expect(h.commands().map((r) => r.commandId)).toEqual([first]);
  });

  it("mints ids for burst members and keeps the renderer's out of the burst", () => {
    const h = harness();
    const minted = ["secret-a", "secret-b"].map((id) =>
      h.start(id, { command: "revisionHistory" })
    );
    for (const id of ["secret-a", "secret-b"]) {
      h.timeline.end(id, { status: 0, cancelled: false });
    }
    h.advance(500);

    for (const id of minted) expect(id).toMatch(UUID);
    expect(minted[0]).not.toBe(minted[1]);
    expect(h.bursts()).toHaveLength(1);
    expect(JSON.stringify(h.records)).not.toContain("secret");
  });
});

describe("entry cap", () => {
  it("drops commands beyond 5,000 tracked entries", () => {
    const h = harness();
    for (let i = 1; i <= 5001; i++) h.start(`c${i}`);

    expect(h.timeline.droppedCount()).toBe(1);
    expect(h.timeline.inFlightCount()).toBe(5000);
    h.timeline.end("c5001", { status: 0, cancelled: false });
    h.timeline.handled("c5001", h.now());
    h.advance(5000);
    expect(h.records).toHaveLength(0);
  });

  it("counts a burst as one entry", () => {
    const h = harness();
    h.start("rh1", { command: "revisionHistory" });
    for (let i = 1; i <= 4999; i++) h.start(`c${i}`);
    h.start("rh2", { command: "revisionHistory" });
    h.start("rh3", { command: "revisionHistory", repositoryRoot: OTHER });

    expect(h.timeline.droppedCount()).toBe(1);
    h.timeline.end("rh1", { status: 0, cancelled: false });
    h.timeline.end("rh2", { status: 0, cancelled: false });
    h.advance(500);
    expect(h.bursts().map((b) => b.count)).toEqual([2]);
  });
});

describe("skew window", () => {
  it("drops an enqueuedAt more than 10 minutes before receivedAt", () => {
    const h = harness();
    h.advance(1_000_000);
    const received = h.now();
    h.start("a", {
      enqueuedAt: received - 600_001,
      requestedAt: received - 600_000,
    });
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now());

    const [r] = h.commands();
    expect(r.marks.enqueued).toBeUndefined();
    expect(r.marks.requested).toBe(received - 600_000);
    expect(r.phases.queueMs).toBeUndefined();
  });

  it("ignores a handledAt an hour in the future", () => {
    const h = harness();
    h.start("a");
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now() + 3_600_000);
    expect(h.records).toHaveLength(0);
    h.advance(2000);

    expect(h.commands()[0].marks.handled).toBeUndefined();
  });

  it("clamps an accepted handledAt to now", () => {
    const h = harness();
    h.start("a");
    h.advance(50);
    h.timeline.end("a", { status: 0, cancelled: false });
    h.timeline.handled("a", h.now() + 1000);

    expect(h.commands()[0].marks.handled).toBe(h.now());
  });
});
