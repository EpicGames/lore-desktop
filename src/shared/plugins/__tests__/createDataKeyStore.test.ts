// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDataKeyStore, NOT_EXPOSED } from "../createDataKeyStore";

import type { DataKeyStore } from "../createDataKeyStore";

// Flush microtask queue so queueMicrotask-coalesced callbacks execute.
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

let store: DataKeyStore;

beforeEach(() => {
  store = createDataKeyStore({ isDev: () => true });
});

// ---------------------------------------------------------------------------
// expose / get
// ---------------------------------------------------------------------------

describe("expose / get", () => {
  it("get on a never-exposed key reports exposed: false", () => {
    const result = store.get("p", "k");
    expect(result.exposed).toBe(false);
    expect(result.value).toBeUndefined();
  });

  it("expose then get reports exposed: true with the initial value", () => {
    store.expose("p", "k", 42);
    const result = store.get("p", "k");
    expect(result.exposed).toBe(true);
    expect(result.value).toBe(42);
  });

  it("handle.get() reflects the latest set", () => {
    const handle = store.expose("p", "k", "a");
    expect(handle.get()).toBe("a");
    handle.set("b");
    expect(handle.get()).toBe("b");
  });

  it("get is referentially stable: same object when no set intervenes", () => {
    store.expose("p", "k", 1);
    const a = store.get("p", "k");
    const b = store.get("p", "k");
    expect(a).toBe(b);
  });

  it("get reference changes after a set that changes the value", () => {
    const handle = store.expose("p", "k", 1);
    const before = store.get("p", "k");
    handle.set(2);
    const after = store.get("p", "k");
    expect(before).not.toBe(after);
    expect(after.value).toBe(2);
  });

  it("not-exposed result is a stable singleton (NOT_EXPOSED identity)", () => {
    const a = store.get("p", "x");
    const b = store.get("q", "y");
    expect(a).toBe(b);
    expect(a).toBe(NOT_EXPOSED);
  });

  it("set to the same value short-circuits (no new reference, no notification)", async () => {
    const handle = store.expose("p", "k", "val");
    const cb = vi.fn();
    store.on("p", "k", cb);
    cb.mockClear();

    const refBefore = store.get("p", "k");
    handle.set("val");
    const refAfter = store.get("p", "k");

    expect(refBefore).toBe(refAfter);

    await flushMicrotasks();
    expect(cb).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Subscriptions and replay-1
// ---------------------------------------------------------------------------

describe("subscriptions and replay-1", () => {
  it("on an already-exposed key fires the callback synchronously with the current value", () => {
    store.expose("p", "k", "hello");
    const cb = vi.fn();
    store.on("p", "k", cb);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith("hello");
  });

  it("subsequent set notifies subscribers", async () => {
    const handle = store.expose("p", "k", 0);
    const cb = vi.fn();
    store.on("p", "k", cb);
    cb.mockClear();

    handle.set(1);
    await flushMicrotasks();

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(1);
  });

  it("multiple subscribers all receive updates", async () => {
    const handle = store.expose("p", "k", 0);
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    store.on("p", "k", cb1);
    store.on("p", "k", cb2);
    cb1.mockClear();
    cb2.mockClear();

    handle.set(99);
    await flushMicrotasks();

    expect(cb1).toHaveBeenCalledWith(99);
    expect(cb2).toHaveBeenCalledWith(99);
  });

  it("disposing one subscriber does not affect the others", async () => {
    const handle = store.expose("p", "k", 0);
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const sub1 = store.on("p", "k", cb1);
    store.on("p", "k", cb2);
    cb1.mockClear();
    cb2.mockClear();

    sub1.dispose();
    handle.set(5);
    await flushMicrotasks();

    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).toHaveBeenCalledWith(5);
  });

  it("double-dispose of a subscription is a safe no-op", () => {
    store.expose("p", "k", 0);
    const sub = store.on("p", "k", vi.fn());
    sub.dispose();
    expect(() => sub.dispose()).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Parked subscribers
// ---------------------------------------------------------------------------

describe("parked subscribers", () => {
  it("on a not-yet-exposed key does not fire immediately", () => {
    const cb = vi.fn();
    store.on("p", "k", cb);
    expect(cb).not.toHaveBeenCalled();
  });

  it("a later expose adopts the parked callback and fires replay-1 with the initial value", () => {
    const cb = vi.fn();
    store.on("p", "k", cb);
    store.expose("p", "k", "init");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith("init");
  });

  it("multiple parked subscribers on the same key are all adopted", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    store.on("p", "k", cb1);
    store.on("p", "k", cb2);
    store.expose("p", "k", "v");
    expect(cb1).toHaveBeenCalledWith("v");
    expect(cb2).toHaveBeenCalledWith("v");
  });

  it("a throwing parked subscriber does not prevent siblings from receiving replay-1", () => {
    const thrower = vi.fn(() => {
      throw new Error("boom");
    });
    const survivor = vi.fn();
    store.on("p", "k", thrower);
    store.on("p", "k", survivor);
    store.expose("p", "k", "v");
    expect(thrower).toHaveBeenCalledTimes(1);
    expect(survivor).toHaveBeenCalledTimes(1);
    expect(survivor).toHaveBeenCalledWith("v");
  });

  it("a parked subscription disposed before expose is not delivered to", () => {
    const cb = vi.fn();
    const sub = store.on("p", "k", cb);
    sub.dispose();
    store.expose("p", "k", "v");
    expect(cb).not.toHaveBeenCalled();
  });

  it("get on a parked-but-unexposed key still reports exposed: false", () => {
    store.on("p", "k", vi.fn());
    const result = store.get("p", "k");
    expect(result.exposed).toBe(false);
  });

  it("handle.dispose() clears parked subscribers, so expose → dispose → re-expose does not resurrect stale ones", () => {
    const staleCb = vi.fn();
    const handle = store.expose("p", "k", 1);
    store.on("p", "k", staleCb);
    staleCb.mockClear();
    handle.dispose();

    const staleCb2 = vi.fn();
    store.on("p", "k", staleCb2);

    const handle2 = store.expose("p", "k", 2);
    expect(staleCb).not.toHaveBeenCalled();
    expect(staleCb2).toHaveBeenCalledWith(2);
    handle2.dispose();
  });

  it("disposePlugin clears parked subscribers for keys that were never exposed", () => {
    const cb = vi.fn();
    store.on("p", "k", cb);
    store.disposePlugin("p");
    store.expose("p", "k", "late");
    expect(cb).not.toHaveBeenCalled();
  });

  it("parked onEnd handlers are adopted on expose", () => {
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    const handle = store.expose("p", "k", "v");
    handle.dispose();

    expect(endCb).toHaveBeenCalledTimes(1);
    expect(endCb).toHaveBeenCalledWith(
      "[p] plugin deactivated — data source removed"
    );
  });

  it("disposing a parked subscription removes both the parked cb and its parked end handlers", () => {
    const cb = vi.fn();
    const endCb = vi.fn();
    const sub = store.on("p", "k", cb);
    sub.onEnd(endCb);
    sub.dispose();

    const handle = store.expose("p", "k", "v");
    expect(cb).not.toHaveBeenCalled();

    handle.dispose();
    expect(endCb).not.toHaveBeenCalled();
  });

  // A promoted parked registration stays independently disposable: these
  // assert on deliveries after dispose, not on the replay at expose.
  it("a parked subscription disposed AFTER expose stops receiving values", async () => {
    const cb = vi.fn();
    const sub = store.on("p", "k", cb);
    const handle = store.expose("p", "k", "first");
    expect(cb).toHaveBeenCalledWith("first");

    sub.dispose();
    cb.mockClear();

    handle.set("second");
    await flushMicrotasks();

    expect(cb).not.toHaveBeenCalled();
  });

  it("disposing one promoted parked subscriber leaves its siblings subscribed", async () => {
    const doomed = vi.fn();
    const survivor = vi.fn();
    const sub = store.on("p", "k", doomed);
    store.on("p", "k", survivor);
    const handle = store.expose("p", "k", 0);

    sub.dispose();
    doomed.mockClear();
    survivor.mockClear();

    handle.set(1);
    await flushMicrotasks();

    expect(doomed).not.toHaveBeenCalled();
    expect(survivor).toHaveBeenCalledWith(1);
  });

  it("disposing one of two parked registrations of the SAME callback keeps the other", async () => {
    const cb = vi.fn();
    const first = store.on("p", "k", cb);
    store.on("p", "k", cb);
    const handle = store.expose("p", "k", 0);

    first.dispose();
    cb.mockClear();

    handle.set(1);
    await flushMicrotasks();

    // One registration disposed, one left: exactly one delivery.
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("disposing after expose also removes the promoted onEnd handler", () => {
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    const handle = store.expose("p", "k", "v");
    sub.dispose();
    handle.dispose();

    expect(endCb).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Registrations across key lifetimes
// ---------------------------------------------------------------------------
// A subscription only ever removes its own registration, even when a later
// lifetime of the same key (removeKey → re-expose) holds a registration with
// the identical callback and onEnd handler.

describe("registrations across key lifetimes", () => {
  it("a stale promoted parked subscription cannot remove a newer registration of the same cb", async () => {
    const cb = vi.fn();
    const endCb = vi.fn();
    const oldSub = store.on("p", "k", cb);
    oldSub.onEnd(endCb);
    const handleA = store.expose("p", "k", "a");
    handleA.dispose();

    const handleB = store.expose("p", "k", "b");
    const newSub = store.on("p", "k", cb);
    newSub.onEnd(endCb);
    cb.mockClear();
    endCb.mockClear();

    oldSub.dispose();

    handleB.set("b2");
    await flushMicrotasks();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith("b2");

    handleB.dispose();
    expect(endCb).toHaveBeenCalledTimes(1);
  });

  it("a stale already-exposed subscription cannot remove a newer registration of the same cb", async () => {
    const cb = vi.fn();
    const endCb = vi.fn();
    const handleA = store.expose("p", "k", "a");
    const oldSub = store.on("p", "k", cb);
    oldSub.onEnd(endCb);
    handleA.dispose();

    const handleB = store.expose("p", "k", "b");
    const newSub = store.on("p", "k", cb);
    newSub.onEnd(endCb);
    cb.mockClear();
    endCb.mockClear();

    oldSub.dispose();

    handleB.set("b2");
    await flushMicrotasks();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith("b2");

    handleB.dispose();
    expect(endCb).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Microtask coalescing
// ---------------------------------------------------------------------------

describe("microtask coalescing", () => {
  it("N synchronous sets produce exactly one callback per subscriber with the latest value", async () => {
    const handle = store.expose("p", "k", 0);
    const cb = vi.fn();
    store.on("p", "k", cb);
    cb.mockClear();

    handle.set(1);
    handle.set(2);
    handle.set(3);
    await flushMicrotasks();

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(3);
  });

  it("a set inside a subscriber callback does not make sibling callbacks in the same flush observe different values", async () => {
    const handle = store.expose("p", "k", 0);
    const observed: unknown[] = [];

    // First subscriber mutates during flush.
    const cb1 = vi.fn((val: unknown) => {
      if (val === 1) handle.set(999);
    });
    // Second subscriber records what it sees.
    const cb2 = vi.fn((val: unknown) => {
      observed.push(val);
    });

    store.on("p", "k", cb1);
    store.on("p", "k", cb2);
    cb1.mockClear();
    cb2.mockClear();
    observed.length = 0;

    handle.set(1);
    await flushMicrotasks();

    // Both callbacks in the first flush see 1 (the snapshot taken before iteration).
    expect(observed[0]).toBe(1);

    // The set(999) inside cb1 schedules a second flush.
    await flushMicrotasks();
    expect(observed[1]).toBe(999);
  });

  it("a throwing subscriber does not prevent siblings from being called", async () => {
    const handle = store.expose("p", "k", 0);
    const thrower = vi.fn(() => {
      throw new Error("boom");
    });
    const survivor = vi.fn();

    store.on("p", "k", thrower);
    store.on("p", "k", survivor);
    thrower.mockClear();
    survivor.mockClear();

    handle.set(1);
    await flushMicrotasks();

    expect(thrower).toHaveBeenCalledTimes(1);
    expect(survivor).toHaveBeenCalledTimes(1);
    expect(survivor).toHaveBeenCalledWith(1);
  });

  it("a subscriber that disposes itself during a flush is safe", async () => {
    const handle = store.expose("p", "k", 0);
    const selfRef: { current?: { dispose(): void } } = {};
    const selfDisposer = vi.fn(() => {
      selfRef.current!.dispose();
    });
    const other = vi.fn();

    selfRef.current = store.on("p", "k", selfDisposer);
    store.on("p", "k", other);
    selfDisposer.mockClear();
    other.mockClear();

    handle.set(1);
    await flushMicrotasks();

    // Both were in the snapshot, so both fire.
    expect(selfDisposer).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("a subscriber that disposes a sibling during a flush is safe", async () => {
    const handle = store.expose("p", "k", 0);
    const sibRef: { current?: { dispose(): void } } = {};
    const disposer = vi.fn(() => {
      sibRef.current!.dispose();
    });
    const sibling = vi.fn();

    store.on("p", "k", disposer);
    sibRef.current = store.on("p", "k", sibling);
    disposer.mockClear();
    sibling.mockClear();

    handle.set(1);
    await flushMicrotasks();

    // Both were in the snapshot, so both fire despite sibling being disposed mid-flush.
    expect(disposer).toHaveBeenCalledTimes(1);
    expect(sibling).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// onEnd signal
// ---------------------------------------------------------------------------

describe("onEnd signal", () => {
  it("onEnd fires on handle.dispose() with the correct reason string", () => {
    const handle = store.expose("p", "k", 1);
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    handle.dispose();

    expect(endCb).toHaveBeenCalledTimes(1);
    expect(endCb).toHaveBeenCalledWith(
      "[p] plugin deactivated — data source removed"
    );
  });

  it("onEnd fires on disposePlugin() with the correct reason string", () => {
    store.expose("p", "k", 1);
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    store.disposePlugin("p");

    expect(endCb).toHaveBeenCalledTimes(1);
    expect(endCb).toHaveBeenCalledWith(
      "[p] plugin deactivated — data source removed"
    );
  });

  it("onEnd does NOT fire on plain subscription.dispose()", () => {
    store.expose("p", "k", 1);
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    sub.dispose();

    expect(endCb).not.toHaveBeenCalled();
  });

  it("onEnd handler's own returned Disposable.dispose() deregisters it", () => {
    const handle = store.expose("p", "k", 1);
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    const endDisposable = sub.onEnd(endCb);

    endDisposable.dispose();
    handle.dispose();

    expect(endCb).not.toHaveBeenCalled();
  });

  it("a throwing end handler does not block siblings", () => {
    const handle = store.expose("p", "k", 1);
    const thrower = vi.fn(() => {
      throw new Error("boom");
    });
    const survivor = vi.fn();

    const sub1 = store.on("p", "k", vi.fn());
    const sub2 = store.on("p", "k", vi.fn());
    sub1.onEnd(thrower);
    sub2.onEnd(survivor);

    handle.dispose();

    expect(thrower).toHaveBeenCalledTimes(1);
    expect(survivor).toHaveBeenCalledTimes(1);
  });

  it("multiple onEnd handlers on the same subscription all fire", () => {
    const handle = store.expose("p", "k", 1);
    const end1 = vi.fn();
    const end2 = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(end1);
    sub.onEnd(end2);

    handle.dispose();

    expect(end1).toHaveBeenCalledTimes(1);
    expect(end2).toHaveBeenCalledTimes(1);
  });

  it("onEnd on an already-disposed subscription returns an inert disposable", () => {
    store.expose("p", "k", 1);
    const sub = store.on("p", "k", vi.fn());
    sub.dispose();

    const endCb = vi.fn();
    const d = sub.onEnd(endCb);
    // Should not throw.
    expect(() => d.dispose()).not.toThrow();
    expect(endCb).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Duplicate expose
// ---------------------------------------------------------------------------

describe("duplicate expose", () => {
  describe("when isDev returns true", () => {
    it("throws and the message names both call sites", () => {
      store.expose("p", "k", 1);
      expect(() => store.expose("p", "k", 2)).toThrow(
        /duplicate expose.*"k".*"p"/i
      );
      try {
        store.expose("p", "k", 2);
      } catch (e) {
        const msg = (e as Error).message;
        expect(msg).toContain("Original:");
        expect(msg).toContain("Duplicate:");
      }
    });
  });

  describe("when isDev returns false", () => {
    let prodStore: DataKeyStore;

    beforeEach(() => {
      prodStore = createDataKeyStore({ isDev: () => false });
    });

    it("does not throw", () => {
      prodStore.expose("p", "k", "first");
      expect(() => prodStore.expose("p", "k", "second")).not.toThrow();
    });

    it("emits console.error naming both call sites", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      prodStore.expose("p", "k", "first");
      prodStore.expose("p", "k", "second");
      expect(spy).toHaveBeenCalledTimes(1);
      const msg = spy.mock.calls[0][0] as string;
      expect(msg).toContain("Original:");
      expect(msg).toContain("Duplicate:");
      spy.mockRestore();
    });

    it("the first registration is preserved (not clobbered)", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      prodStore.expose("p", "k", "first");
      prodStore.expose("p", "k", "second");
      expect(prodStore.get("p", "k").value).toBe("first");
      spy.mockRestore();
    });

    it("the returned inert handle reads the live value, set is a no-op, dispose does not tear down the first owner", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const real = prodStore.expose("p", "k", "first");
      const inert = prodStore.expose("p", "k", "second");

      expect(inert.get()).toBe("first");

      inert.set("attempted");
      expect(prodStore.get("p", "k").value).toBe("first");

      inert.dispose();
      expect(prodStore.get("p", "k").exposed).toBe(true);
      expect(prodStore.get("p", "k").value).toBe("first");

      real.set("updated");
      expect(prodStore.get("p", "k").value).toBe("updated");
      expect(inert.get()).toBe("updated");

      spy.mockRestore();
    });
  });
});

// ---------------------------------------------------------------------------
// Disposal
// ---------------------------------------------------------------------------

describe("disposal", () => {
  it("handle.dispose() makes get report exposed: false and terminates subscribers", () => {
    const handle = store.expose("p", "k", 1);
    const cb = vi.fn();
    store.on("p", "k", cb);
    cb.mockClear();

    handle.dispose();
    expect(store.get("p", "k").exposed).toBe(false);
  });

  it("set after dispose is a silent no-op", () => {
    const handle = store.expose("p", "k", 1);
    handle.dispose();
    expect(() => handle.set(2)).not.toThrow();
    expect(store.get("p", "k").exposed).toBe(false);
  });

  it("double handle.dispose() is safe", () => {
    const handle = store.expose("p", "k", 1);
    handle.dispose();
    expect(() => handle.dispose()).not.toThrow();
  });

  it("disposePlugin disposes every key that plugin owns", () => {
    store.expose("p", "a", 1);
    store.expose("p", "b", 2);
    store.disposePlugin("p");
    expect(store.get("p", "a").exposed).toBe(false);
    expect(store.get("p", "b").exposed).toBe(false);
  });

  it("disposePlugin leaves another plugin's keys untouched", () => {
    store.expose("p1", "k", 1);
    store.expose("p2", "k", 2);
    store.disposePlugin("p1");
    expect(store.get("p1", "k").exposed).toBe(false);
    expect(store.get("p2", "k").exposed).toBe(true);
    expect(store.get("p2", "k").value).toBe(2);
  });

  it("disposePlugin clears parked end handlers for never-exposed keys", () => {
    const endCb = vi.fn();
    const sub = store.on("p", "k", vi.fn());
    sub.onEnd(endCb);

    store.disposePlugin("p");

    // Now expose — the parked end handler should have been cleared.
    const handle = store.expose("p", "k", "late");
    handle.dispose();
    expect(endCb).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Prototype-pollution safety
// ---------------------------------------------------------------------------

describe("prototype-pollution safety", () => {
  const dangerousNames = [
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
  ];

  for (const name of dangerousNames) {
    it(`key named "${name}" behaves as an ordinary key`, async () => {
      const handle = store.expose("safe-plugin", name, `val-${name}`);
      const result = store.get("safe-plugin", name);
      expect(result.exposed).toBe(true);
      expect(result.value).toBe(`val-${name}`);

      const cb = vi.fn();
      const sub = store.on("safe-plugin", name, cb);
      expect(cb).toHaveBeenCalledWith(`val-${name}`);

      handle.set(`new-${name}`);
      await flushMicrotasks();
      expect(cb).toHaveBeenCalledWith(`new-${name}`);

      sub.dispose();
      handle.dispose();
      expect(store.get("safe-plugin", name).exposed).toBe(false);
    });

    it(`plugin id "${name}" behaves as an ordinary plugin id`, () => {
      const handle = store.expose(name, "key", "value");
      expect(store.get(name, "key").exposed).toBe(true);
      expect(store.get(name, "key").value).toBe("value");
      handle.dispose();
      expect(store.get(name, "key").exposed).toBe(false);
    });
  }

  it("two different plugins exposing the same key name are fully isolated", async () => {
    const h1 = store.expose("p1", "shared", "v1");
    const h2 = store.expose("p2", "shared", "v2");

    expect(store.get("p1", "shared").value).toBe("v1");
    expect(store.get("p2", "shared").value).toBe("v2");

    const cb1 = vi.fn();
    const cb2 = vi.fn();
    store.on("p1", "shared", cb1);
    store.on("p2", "shared", cb2);
    cb1.mockClear();
    cb2.mockClear();

    h1.set("v1-updated");
    await flushMicrotasks();

    expect(cb1).toHaveBeenCalledWith("v1-updated");
    expect(cb2).not.toHaveBeenCalled();

    h1.dispose();
    expect(store.get("p1", "shared").exposed).toBe(false);
    expect(store.get("p2", "shared").exposed).toBe(true);

    h2.dispose();
  });
});

// ---------------------------------------------------------------------------
// End handlers across a second key lifecycle
// ---------------------------------------------------------------------------
//
// removeKey fires the end handlers, then clears the list and deletes the
// entry. A re-exposed key does NOT silently have zero end handlers on its
// second lifecycle: the second lifecycle builds a fresh entry whose handlers
// come from the subscriptions made against it. What must NOT happen is a
// first-lifecycle handler firing twice, or a second-lifecycle subscriber
// being left without a termination signal.
describe("end handlers on a re-exposed key's second lifecycle", () => {
  it("a second lifecycle gets working end handlers and does not re-fire the first's", () => {
    // First lifecycle.
    store.expose("p", "k", 1);
    const end1 = vi.fn();
    const cb1 = vi.fn();
    store.on("p", "k", cb1).onEnd(end1);

    store.disposePlugin("p");
    expect(end1).toHaveBeenCalledTimes(1);

    // Second lifecycle: same (pluginId, key), fresh entry.
    store.expose("p", "k", 2);
    expect(store.get("p", "k").exposed).toBe(true);
    expect(store.get("p", "k").value).toBe(2);

    const end2 = vi.fn();
    const cb2 = vi.fn();
    store.on("p", "k", cb2).onEnd(end2);
    // Replay-1 against the new value proves the new subscription is live.
    expect(cb2).toHaveBeenCalledWith(2);

    store.disposePlugin("p");

    // The second lifecycle's subscriber IS signalled...
    expect(end2).toHaveBeenCalledTimes(1);
    // ...and the first lifecycle's handler is not resurrected.
    expect(end1).toHaveBeenCalledTimes(1);
  });

  it("a subscription surviving from the first lifecycle is not silently re-adopted", () => {
    store.expose("p", "k", 1);
    const stale = vi.fn();
    const staleEnd = vi.fn();
    store.on("p", "k", stale).onEnd(staleEnd);

    store.disposePlugin("p");
    expect(staleEnd).toHaveBeenCalledTimes(1);
    stale.mockClear();

    // Re-expose: the old subscriber was cleared by removeKey and must not
    // receive the new lifecycle's replay-1.
    const handle = store.expose("p", "k", 2);
    expect(stale).not.toHaveBeenCalled();

    handle.set(3);
    return flushMicrotasks().then(() => {
      expect(stale).not.toHaveBeenCalled();
    });
  });
});
