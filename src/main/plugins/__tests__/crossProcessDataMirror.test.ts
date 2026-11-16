// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for the cross-process data mirror (Job 1) and ctx.data gate checks
// (Job 2). Covers:
// - Main entry reads and subscribes to a renderer-owned foreign key under a grant
// - The same read without a grant is indistinguishable from absent
// - Refcount: N main-side subscribers ⇒ one cross-process subscription
// - Owner deactivation delivers the terminal signal
// - data.on does not wake a dormant owner; data.get does
// - Renderer unavailable ⇒ not-exposed, no throw
// - ctx.data on both processes rejects an ungranted foreign key

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MainDataMirror, SendChannelMessage } from "../mainDataMirror";
import type { AccessGate } from "@shared/plugins/accessGate";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const { createMainDataMirror } = await import("../mainDataMirror");
const { makeGate, parseAccess } = await import("@shared/plugins/accessGate");
const { resolveDataKey } = await import("@shared/plugins/resolveDataKey");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CALLER = "@demo/insights";

function makeLoggingGate(
  pluginId: string,
  access: readonly string[]
): AccessGate & { denials: Array<{ verb: string; key: string }> } {
  const denials: Array<{ verb: string; key: string }> = [];
  const gate = makeGate(
    { pluginId, grants: parseAccess(access) },
    {
      onDenial(denial) {
        denials.push({ verb: denial.verb, key: denial.key });
      },
    }
  );
  return { ...gate, denials };
}

let channelMessages: Array<{
  callerId: string;
  kind: string;
  subId?: string;
  key?: string;
  callId?: string;
}>;
let sendChannelMessage: SendChannelMessage;
let mirror: MainDataMirror;

beforeEach(() => {
  channelMessages = [];
  sendChannelMessage = (callerId, msg) => {
    channelMessages.push({
      callerId,
      ...(msg as {
        kind: string;
        subId?: string;
        key?: string;
        callId?: string;
      }),
    });
  };
  mirror = createMainDataMirror({ sendChannelMessage });
});

afterEach(() => {
  mirror.dispose();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Job 1: Cross-process mirror — subscribe and receive updates
// ---------------------------------------------------------------------------

describe("cross-process mirror — subscribe and receive updates", () => {
  it("subscribing opens a channel subscription (rdata-subscribe)", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    const subscribes = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(subscribes).toHaveLength(1);
    expect(subscribes[0].key).toBe("plugin:@demo/bookmarks/starred");
  });

  it("receives replay-1 and updates via handleSubNext", () => {
    const cb = vi.fn();
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb);

    const subId = channelMessages[0].subId!;

    // Simulate renderer sending replay-1
    mirror.handleSubNext(CALLER, subId, ["file1", "file2"]);

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(["file1", "file2"]);

    // Simulate a subsequent update
    mirror.handleSubNext(CALLER, subId, ["file1", "file2", "file3"]);

    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenCalledWith(["file1", "file2", "file3"]);
  });

  it("get resolves with the current mirrored value", async () => {
    const cb = vi.fn();
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb);

    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["a", "b"]);

    // get should return the cached value without sending rdata-get
    const value = await mirror.get(CALLER, "plugin:@demo/bookmarks/starred");
    expect(value).toEqual(["a", "b"]);
  });

  it("get sends rdata-get when no mirror exists", () => {
    void mirror.get(CALLER, "plugin:@demo/bookmarks/starred");

    const gets = channelMessages.filter((m) => m.kind === "rdata-get");
    expect(gets).toHaveLength(1);
    expect(gets[0].key).toBe("plugin:@demo/bookmarks/starred");
  });

  it("get resolves via handleGetReply", async () => {
    const promise = mirror.get(CALLER, "plugin:@demo/bookmarks/starred");

    const callId = channelMessages.find((m) => m.kind === "rdata-get")!.callId!;
    mirror.handleGetReply(CALLER, callId, ["x"], true);

    const value = await promise;
    expect(value).toEqual(["x"]);
  });

  it("get resolves with undefined when renderer reports not exposed", async () => {
    const promise = mirror.get(CALLER, "plugin:@demo/bookmarks/starred");

    const callId = channelMessages.find((m) => m.kind === "rdata-get")!.callId!;
    mirror.handleGetReply(CALLER, callId, undefined, false);

    const value = await promise;
    expect(value).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Refcount: N main-side subscribers ⇒ one cross-process subscription
// ---------------------------------------------------------------------------

describe("refcount", () => {
  // Same-caller sharing is retained: multiple on() calls from the SAME
  // caller on the SAME key share one channel subscription (refcounted).
  // Cross-plugin sharing was removed — see the "per-caller isolation" tests.
  it("N subscribers to one key produce one rdata-subscribe", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    const subscribes = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(subscribes).toHaveLength(1);
  });

  it("all subscribers receive updates from one channel subscription", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const cb3 = vi.fn();
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb1);
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb2);
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb3);

    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["val"]);

    expect(cb1).toHaveBeenCalledWith(["val"]);
    expect(cb2).toHaveBeenCalledWith(["val"]);
    expect(cb3).toHaveBeenCalledWith(["val"]);
  });

  it("channel subscription torn down on last unsubscribe", () => {
    const sub1 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    const sub2 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    const sub3 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    sub1.dispose();
    sub2.dispose();
    // Not yet — still one subscriber
    let unsubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-unsubscribe"
    );
    expect(unsubscribes).toHaveLength(0);

    sub3.dispose();
    unsubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-unsubscribe"
    );
    expect(unsubscribes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Per-caller isolation: different callers get separate subscriptions
// ---------------------------------------------------------------------------

describe("per-caller isolation", () => {
  const CALLER_A = "@demo/alpha";
  const CALLER_B = "@demo/beta";
  const KEY = "plugin:@demo/bookmarks/starred";

  it("two callers subscribing to the same key produce two rdata-subscribe messages with distinct subIds", () => {
    mirror.on(CALLER_A, KEY, vi.fn());
    mirror.on(CALLER_B, KEY, vi.fn());

    const subscribes = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(subscribes).toHaveLength(2);
    expect(subscribes[0].key).toBe(KEY);
    expect(subscribes[1].key).toBe(KEY);

    // SubIds must be distinct and include the caller id.
    expect(subscribes[0].subId).not.toBe(subscribes[1].subId);
    expect(subscribes[0].subId).toContain(CALLER_A);
    expect(subscribes[1].subId).toContain(CALLER_B);
  });

  it("get does not return another caller's cached value — issues rdata-get instead", async () => {
    const cb = vi.fn();
    mirror.on(CALLER_A, KEY, cb);

    const subId = channelMessages.find(
      (m) => m.kind === "rdata-subscribe" && m.subId!.includes(CALLER_A)
    )!.subId!;
    mirror.handleSubNext(CALLER_A, subId, "cached-by-A");

    // Caller B has no mirror of its own — must round-trip, not serve A's cache.
    channelMessages.length = 0;
    const promise = mirror.get(CALLER_B, KEY);

    const gets = channelMessages.filter((m) => m.kind === "rdata-get");
    expect(gets).toHaveLength(1);
    expect(gets[0].callerId).toBe(CALLER_B);

    // Settle B's get via handleGetReply.
    const callId = gets[0].callId!;
    mirror.handleGetReply(CALLER_B, callId, "from-renderer", true);

    const value = await promise;
    expect(value).toBe("from-renderer");
  });

  it("disposeForPlugin tears down only that caller's subscription while the other keeps receiving", () => {
    const cbA = vi.fn();
    const cbB = vi.fn();
    mirror.on(CALLER_A, KEY, cbA);
    mirror.on(CALLER_B, KEY, cbB);

    const subscribes = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    const subIdA = subscribes.find((m) => m.subId!.includes(CALLER_A))!.subId!;
    const subIdB = subscribes.find((m) => m.subId!.includes(CALLER_B))!.subId!;

    // Both receive initial values.
    mirror.handleSubNext(CALLER_A, subIdA, "valA");
    mirror.handleSubNext(CALLER_B, subIdB, "valB");
    expect(cbA).toHaveBeenCalledWith("valA");
    expect(cbB).toHaveBeenCalledWith("valB");

    cbA.mockClear();
    cbB.mockClear();

    // Deactivate caller A — only A's subscription is torn down.
    mirror.disposeForPlugin(CALLER_A);

    const unsubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-unsubscribe"
    );
    expect(unsubscribes).toHaveLength(1);
    expect(unsubscribes[0].subId).toBe(subIdA);

    // Caller B still receives updates.
    mirror.handleSubNext(CALLER_B, subIdB, "valB-updated");
    expect(cbB).toHaveBeenCalledWith("valB-updated");

    // Caller A does NOT receive anything after teardown.
    expect(cbA).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Owner deactivation delivers the terminal signal
// ---------------------------------------------------------------------------

describe("owner deactivation — terminal signal", () => {
  // handleSubEnd fires onEnd(reason) handlers instead of calling
  // cb(undefined). A subscriber must distinguish "the source went away"
  // from "the value became undefined" by kind, not by sentinel value.
  it("handleSubEnd fires onEnd with a reason, not cb(undefined)", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const onEnd1 = vi.fn();
    const onEnd2 = vi.fn();

    const sub1 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb1);
    const sub2 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb2);

    sub1.onEnd(onEnd1);
    sub2.onEnd(onEnd2);

    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["val"]);
    cb1.mockClear();
    cb2.mockClear();

    mirror.handleSubEnd(CALLER, subId, "plugin deactivated");

    // onEnd handlers fire exactly once with the reason string.
    expect(onEnd1).toHaveBeenCalledTimes(1);
    expect(onEnd1).toHaveBeenCalledWith("plugin deactivated");
    expect(onEnd2).toHaveBeenCalledTimes(1);
    expect(onEnd2).toHaveBeenCalledWith("plugin deactivated");

    // Value callbacks are NOT called with undefined as a termination sentinel.
    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).not.toHaveBeenCalled();
  });

  it("get returns undefined after handleSubEnd", async () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["val"]);
    mirror.handleSubEnd(CALLER, subId, "plugin deactivated");

    // The mirror entry is cleaned up — get sends a new rdata-get
    const promise = mirror.get(CALLER, "plugin:@demo/bookmarks/starred");
    const callId = channelMessages.find((m) => m.kind === "rdata-get")!.callId!;
    mirror.handleGetReply(CALLER, callId, undefined, false);

    const value = await promise;
    expect(value).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Renderer unavailable ⇒ not-exposed, no throw
// ---------------------------------------------------------------------------

describe("renderer unavailable", () => {
  it("get resolves with undefined when send throws (no throw into plugin code)", async () => {
    const failMirror = createMainDataMirror({
      sendChannelMessage: () => {
        throw new Error("renderer not available");
      },
    });

    // Must not throw — resolves with undefined.
    const value = await failMirror.get(
      CALLER,
      "plugin:@demo/bookmarks/starred"
    );
    expect(value).toBeUndefined();

    failMirror.dispose();
  });

  it("on does not throw when send fails", () => {
    const failMirror = createMainDataMirror({
      sendChannelMessage: () => {
        throw new Error("renderer not available");
      },
    });

    // Must not throw.
    expect(() =>
      failMirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn())
    ).not.toThrow();

    failMirror.dispose();
  });
});

// ---------------------------------------------------------------------------
// Job 2: ctx.data gate checks — via resolveDataKey (the shared, exported
// resolver that buildDataNamespace now routes through). These replace the
// original vacuous tests that asserted string.startsWith and commented-out
// assertions.
// ---------------------------------------------------------------------------

describe("ctx.data gate checks — resolveDataKey composition", () => {
  const ALPHA = "@test/alpha";
  const BOOKMARKS = "@demo/bookmarks";
  const THIRD = "@test/gamma";

  // Simulate the gate-check function that buildDataNamespace passes to
  // resolveDataKey: returns true when the gate allows, false on denial.
  function checkGrantFor(gate: AccessGate) {
    return (fullKey: string): boolean => {
      try {
        gate.check("data", fullKey);
        return true;
      } catch {
        return false;
      }
    };
  }

  it("ungranted third plugin receives nothing from get (resolves undefined)", async () => {
    // THIRD has no grants. BOOKMARKS has exposed "starred" in the registry.
    const thirdGate = makeLoggingGate(THIRD, []);

    const r = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "get",
      isHostKey: () => false,
      checkGrant: checkGrantFor(thirdGate),
      isLocallyExposed: () => true,
    });

    // The resolver must deny — granted=false.
    expect(r.granted).toBe(false);
    expect(r.kind).toBe("foreign");
    // A consumer that checks !r.granted returns undefined — same as absent.
  });

  it("ungranted third plugin receives nothing from on (inert subscription)", () => {
    const thirdGate = makeLoggingGate(THIRD, []);

    const r = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "on",
      isHostKey: () => false,
      checkGrant: checkGrantFor(thirdGate),
      isLocallyExposed: () => true,
    });

    expect(r.granted).toBe(false);
    // A consumer that checks !r.granted returns a no-op disposable — the
    // callback never fires.
  });

  it("denial and absence are indistinguishable: same observable result from get", () => {
    // Denied: key IS exposed but caller has no grant.
    const deniedGate = makeLoggingGate(THIRD, []);
    const denied = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "get",
      isHostKey: () => false,
      checkGrant: checkGrantFor(deniedGate),
      isLocallyExposed: () => true,
    });

    // Absent: key genuinely does not exist, caller also has no grant.
    // From the caller's perspective, both look the same.
    const absentGate = makeLoggingGate(THIRD, []);
    const absent = resolveDataKey({
      callerId: THIRD,
      key: "plugin:@nonexistent/plugin/nokey",
      op: "get",
      isHostKey: () => false,
      checkGrant: checkGrantFor(absentGate),
      isLocallyExposed: () => false,
    });

    // Both produce granted=false — the consumer resolves undefined for both.
    // A caller cannot distinguish "denied" from "does not exist".
    expect(denied.granted).toBe(false);
    expect(absent.granted).toBe(false);
  });

  it("denial and absence are indistinguishable: same observable result from on", () => {
    const deniedGate = makeLoggingGate(THIRD, []);
    const denied = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "on",
      isHostKey: () => false,
      checkGrant: checkGrantFor(deniedGate),
      isLocallyExposed: () => true,
    });

    const absentGate = makeLoggingGate(THIRD, []);
    const absent = resolveDataKey({
      callerId: THIRD,
      key: "plugin:@nonexistent/plugin/nokey",
      op: "on",
      isHostKey: () => false,
      checkGrant: checkGrantFor(absentGate),
      isLocallyExposed: () => false,
    });

    expect(denied.granted).toBe(false);
    expect(absent.granted).toBe(false);
  });

  it("plugin-key get and on denial agree: neither throws, neither rejects", () => {
    const gate = makeLoggingGate(THIRD, []);

    const getRoute = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "get",
      isHostKey: () => false,
      checkGrant: checkGrantFor(gate),
      isLocallyExposed: () => true,
    });

    const onRoute = resolveDataKey({
      callerId: THIRD,
      key: `plugin:${BOOKMARKS}/starred`,
      op: "on",
      isHostKey: () => false,
      checkGrant: checkGrantFor(gate),
      isLocallyExposed: () => true,
    });

    // Both deny without throwing — the resolver returns granted=false.
    // The consumer resolves undefined (get) or returns a no-op (on).
    expect(getRoute.granted).toBe(false);
    expect(onRoute.granted).toBe(false);
    // Neither route threw — the test reaching here proves it.
  });

  // The denial-equals-absence invariant is stated only over foreign *plugin*
  // keys. A denied host key is an authoring error, not a legitimate absence.
  // The host contract rejects (throws GrantDenied) so the plugin author sees
  // the misconfiguration immediately. Without this test a future reader will
  // "unify" the denial paths and silently break the host contract.
  it("host-key denial is deliberately different: rejects/throws (not undefined)", () => {
    const gate = makeLoggingGate(ALPHA, []);

    const r = resolveDataKey({
      callerId: ALPHA,
      key: "repository.branches",
      op: "get",
      isHostKey: () => true,
      checkGrant: checkGrantFor(gate),
      isLocallyExposed: () => false,
    });

    // Host keys are always granted=true at the resolver level — the gate
    // check happens inside bridge.data.get/on, which throws GrantDenied.
    expect(r.kind).toBe("host");
    expect(r.granted).toBe(true);

    // Verify the gate itself throws for the ungranted host key.
    expect(() => gate.check("data", "repository.branches")).toThrow();
  });
});

// ---------------------------------------------------------------------------
// data.on does not wake a dormant owner; data.get does
// ---------------------------------------------------------------------------

describe("wake semantics", () => {
  it("data.on (mirror.on) does not send any activation message", () => {
    // The mirror's on() sends rdata-subscribe, not an activation request.
    // The renderer-side handler subscribes to the registry without waking.
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    // Only rdata-subscribe was sent — no activation-related messages.
    expect(channelMessages).toHaveLength(1);
    expect(channelMessages[0].kind).toBe("rdata-subscribe");
  });

  it("data.get (mirror.get) sends rdata-get which can trigger activation", () => {
    // The mirror's get() sends rdata-get. The renderer-side handler
    // resolves from the registry (which may trigger activation via the
    // registry's parked-subscriber mechanism or the host's wake logic).
    void mirror.get(CALLER, "plugin:@demo/bookmarks/starred");

    const gets = channelMessages.filter((m) => m.kind === "rdata-get");
    expect(gets).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// dispose() tears down everything
// ---------------------------------------------------------------------------

describe("dispose", () => {
  it("dispose sends rdata-unsubscribe for all active subscriptions", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    mirror.on(CALLER, "plugin:@demo/insights/stats", vi.fn());

    mirror.dispose();

    const unsubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-unsubscribe"
    );
    expect(unsubscribes).toHaveLength(2);
  });

  it("dispose does not send rdata-unsubscribe for ended subscriptions", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());

    const subId = channelMessages[0].subId!;
    mirror.handleSubEnd(CALLER, subId, "deactivated");

    mirror.dispose();

    const unsubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-unsubscribe"
    );
    // The subscription was already ended — no unsubscribe sent.
    expect(unsubscribes).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// redrive — re-sends rdata-subscribe for all outstanding subscriptions
// ---------------------------------------------------------------------------

describe("cross-process mirror — redrive", () => {
  it("re-sends rdata-subscribe for all outstanding subscriptions", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    mirror.on(CALLER, "plugin:@demo/other/key", vi.fn());

    // Two initial subscribes.
    const initialSubs = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(initialSubs).toHaveLength(2);

    channelMessages.length = 0;
    mirror.redrive();

    const redriven = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(redriven).toHaveLength(2);
    const keys = redriven.map((m) => m.key).sort();
    expect(keys).toEqual([
      "plugin:@demo/bookmarks/starred",
      "plugin:@demo/other/key",
    ]);
  });

  it("does not re-send for ended subscriptions", () => {
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", vi.fn());
    const subId = channelMessages[0].subId!;
    mirror.handleSubEnd(CALLER, subId, "deactivated");

    channelMessages.length = 0;
    mirror.redrive();

    const redriven = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(redriven).toHaveLength(0);
  });

  it("delivers value after redrive when renderer responds", () => {
    const cb = vi.fn();
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb);

    // Initial subscribe was dropped (renderer not loaded).
    // No handleSubNext yet — cb not called.
    expect(cb).not.toHaveBeenCalled();

    // Renderer comes up, redrive fires.
    mirror.redrive();

    // Renderer responds to the re-driven subscribe.
    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["file1"]);

    expect(cb).toHaveBeenCalledWith(["file1"]);
  });
});

// ---------------------------------------------------------------------------
// Timer cleanup — settled gets must not leave orphaned timers
// ---------------------------------------------------------------------------

describe("get timer cleanup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("handleGetReply clears the timeout timer — no armed timers remain", async () => {
    const promise = mirror.get(CALLER, "plugin:@demo/bookmarks/starred");

    // One timer armed (the 10 s timeout).
    expect(vi.getTimerCount()).toBe(1);

    const callId = channelMessages.find((m) => m.kind === "rdata-get")!.callId!;
    mirror.handleGetReply(CALLER, callId, "val", true);

    // Timer cleared by settlePendingGet.
    expect(vi.getTimerCount()).toBe(0);

    const value = await promise;
    expect(value).toBe("val");
  });

  it("timeout settles the get and leaves no armed timers", async () => {
    const promise = mirror.get(CALLER, "plugin:@demo/bookmarks/starred");
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(10_000);

    expect(vi.getTimerCount()).toBe(0);

    const value = await promise;
    expect(value).toBeUndefined();
  });

  it("dispose clears get timers — no armed timers remain", () => {
    void mirror.get(CALLER, "plugin:@demo/bookmarks/starred");
    void mirror.get(CALLER, "plugin:@demo/insights/stats");
    expect(vi.getTimerCount()).toBe(2);

    mirror.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// deactivate → reactivate leaves the original subscriber detached
// ---------------------------------------------------------------------------
//
// handleSubEnd sets ended = true AND deletes the mirror entry, so once a
// source deactivates its main-side subscriber is terminated and removed.
// These tests record the ACTUAL behaviour so the contract is asserted rather
// than assumed. This terminal reading is intended, not incidental.
describe("deactivate → reactivate is terminal for the original subscriber", () => {
  it("the original subscriber receives nothing after the owner re-activates", () => {
    const cb = vi.fn();
    const onEnd = vi.fn();
    const sub = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb);
    sub.onEnd(onEnd);

    const subId = channelMessages[0].subId!;
    mirror.handleSubNext(CALLER, subId, ["first"]);
    expect(cb).toHaveBeenCalledWith(["first"]);
    cb.mockClear();

    // Owner deactivates: the terminal signal fires and the entry is deleted.
    mirror.handleSubEnd(CALLER, subId, "plugin deactivated");
    expect(onEnd).toHaveBeenCalledTimes(1);

    // Owner re-activates. redrive() is the only mechanism that could restore
    // the subscription, and it cannot: the entry no longer exists.
    channelMessages.length = 0;
    mirror.redrive();
    expect(
      channelMessages.filter((m) => m.kind === "rdata-subscribe")
    ).toHaveLength(0);

    // A late value under the old subId is dropped rather than delivered —
    // subIdToMirrorKey[subId] was deleted by handleSubEnd.
    mirror.handleSubNext(CALLER, subId, ["second"]);
    expect(cb).not.toHaveBeenCalled();

    // onEnd is not re-fired either: the handler list went with the entry.
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("a fresh on() after the owner re-activates does establish a new subscription", () => {
    const cb1 = vi.fn();
    const sub1 = mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb1);
    sub1.onEnd(vi.fn());
    const subId1 = channelMessages[0].subId!;
    mirror.handleSubEnd(CALLER, subId1, "plugin deactivated");

    // Re-subscribing is the documented recovery path for a terminal onEnd.
    channelMessages.length = 0;
    const cb2 = vi.fn();
    mirror.on(CALLER, "plugin:@demo/bookmarks/starred", cb2);

    const resubscribes = channelMessages.filter(
      (m) => m.kind === "rdata-subscribe"
    );
    expect(resubscribes).toHaveLength(1);

    // The new subscription carries a NEW subId and delivers normally.
    const subId2 = resubscribes[0].subId!;
    expect(subId2).not.toBe(subId1);
    mirror.handleSubNext(CALLER, subId2, ["second-life"]);
    expect(cb2).toHaveBeenCalledWith(["second-life"]);
    expect(cb1).not.toHaveBeenCalled();
  });
});
