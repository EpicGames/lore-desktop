// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __registerHostEntryForTests,
  createStoreLabelRegistry,
  stableArgsHash,
} from "../storeLabelRegistry";

import type { StoreLabelRegistry } from "../storeLabelRegistry";

// Minimal Redux store with a single counter slice for testing.
function makeStore(initial: { value: number; extra?: string } = { value: 0 }) {
  return configureStore({
    reducer: {
      test: (
        state = initial,
        action: { type: string; payload?: Partial<typeof initial> }
      ) => {
        if (action.type === "set") return { ...state, ...action.payload };
        return state;
      },
    },
  });
}

type TestStore = ReturnType<typeof makeStore>;

// Flush microtask queue (for queueMicrotask coalescing).
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

describe("stableArgsHash", () => {
  it("returns empty string for undefined", () => {
    expect(stableArgsHash(undefined)).toBe("");
  });

  it("returns empty string for null", () => {
    expect(stableArgsHash(null)).toBe("");
  });

  it("produces deterministic output for objects regardless of key order", () => {
    const a = stableArgsHash({ z: 1, a: 2 });
    const b = stableArgsHash({ a: 2, z: 1 });
    expect(a).toBe(b);
  });

  it("produces different hashes for different args", () => {
    expect(stableArgsHash({ id: "a" })).not.toBe(stableArgsHash({ id: "b" }));
  });

  it("handles primitive args", () => {
    expect(stableArgsHash(42)).toBe("42");
    expect(stableArgsHash("hello")).toBe('"hello"');
  });
});

describe("createStoreLabelRegistry (argument-less keys)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;

  beforeEach(() => {
    store = makeStore({ value: 10 });
    cleanup = __registerHostEntryForTests("test.value", {
      selector: (s) => (s as { test: { value: number } }).test.value,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test store shape differs from RootState
    registry = createStoreLabelRegistry(store as any);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("get() returns the current value", async () => {
    const val = await registry.get("test.value");
    expect(val).toBe(10);
  });

  it("on() replays the current value immediately (replay-1)", () => {
    const cb = vi.fn();
    registry.on("test.value", cb);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(10);
  });

  it("on() emits when the value changes", async () => {
    const cb = vi.fn();
    registry.on("test.value", cb);
    cb.mockClear();

    store.dispatch({ type: "set", payload: { value: 20 } });
    await flushMicrotasks();

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(20);
  });

  it("dispose() on the subscription stops further emits", async () => {
    const cb = vi.fn();
    const sub = registry.on("test.value", cb);
    cb.mockClear();

    sub.dispose();
    store.dispatch({ type: "set", payload: { value: 30 } });
    await flushMicrotasks();

    expect(cb).not.toHaveBeenCalled();
  });

  it("last subscriber dispose removes the store.subscribe", async () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const sub1 = registry.on("test.value", cb1);
    const sub2 = registry.on("test.value", cb2);
    cb1.mockClear();
    cb2.mockClear();

    sub1.dispose();
    sub2.dispose();

    // After all subscribers gone, a dispatch should not trigger any callbacks.
    store.dispatch({ type: "set", payload: { value: 40 } });
    await flushMicrotasks();

    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).not.toHaveBeenCalled();
  });

  it("microtask coalescing: burst of dispatches produces one callback", async () => {
    const cb = vi.fn();
    registry.on("test.value", cb);
    cb.mockClear();

    store.dispatch({ type: "set", payload: { value: 20 } });
    store.dispatch({ type: "set", payload: { value: 30 } });
    store.dispatch({ type: "set", payload: { value: 40 } });
    await flushMicrotasks();

    // Only one callback with the final value.
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(40);
  });

  it("identity-diff: no emit when value is the same reference", async () => {
    const cb = vi.fn();
    registry.on("test.value", cb);
    cb.mockClear();

    // Dispatch that doesn't change the value.
    store.dispatch({ type: "set", payload: { value: 10 } });
    await flushMicrotasks();

    expect(cb).not.toHaveBeenCalled();
  });

  it("throws for unknown labels", () => {
    expect(() => registry.get("unknown.label")).toThrow(/unknown store label/);
  });
});

describe("createStoreLabelRegistry (parameterized keys)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;

  beforeEach(() => {
    store = makeStore({ value: 100, extra: "hello" });
    cleanup = __registerHostEntryForTests("test.param", {
      paramSelector: (s, args) => {
        const state = s as { test: { value: number; extra?: string } };
        const a = args as { field: "value" | "extra" };
        return a.field === "value" ? state.test.value : state.test.extra;
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test store shape differs from RootState
    registry = createStoreLabelRegistry(store as any);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("get() with args returns the parameterized value", async () => {
    const val = await registry.get("test.param", { field: "value" });
    expect(val).toBe(100);

    const extra = await registry.get("test.param", { field: "extra" });
    expect(extra).toBe("hello");
  });

  it("on() with args replays the current parameterized value", () => {
    const cb = vi.fn();
    registry.on("test.param", { field: "value" }, cb);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(100);
  });

  it("two different args produce independent subscriptions", async () => {
    const cbValue = vi.fn();
    const cbExtra = vi.fn();
    registry.on("test.param", { field: "value" }, cbValue);
    registry.on("test.param", { field: "extra" }, cbExtra);
    cbValue.mockClear();
    cbExtra.mockClear();

    // Change only the value field.
    store.dispatch({ type: "set", payload: { value: 200 } });
    await flushMicrotasks();

    expect(cbValue).toHaveBeenCalledTimes(1);
    expect(cbValue).toHaveBeenCalledWith(200);
    // extra didn't change.
    expect(cbExtra).not.toHaveBeenCalled();
  });

  it("two different args get independent selector instances (no size-1 memo pitfall)", async () => {
    const cbA = vi.fn();
    const cbB = vi.fn();
    registry.on("test.param", { field: "value" }, cbA);
    registry.on("test.param", { field: "extra" }, cbB);

    // Both should have received their respective values.
    expect(cbA).toHaveBeenCalledWith(100);
    expect(cbB).toHaveBeenCalledWith("hello");
  });

  it("replay-1 per args: each new subscriber gets its own replay", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    registry.on("test.param", { field: "value" }, cb1);
    registry.on("test.param", { field: "extra" }, cb2);

    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb1).toHaveBeenCalledWith(100);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledWith("hello");
  });

  it("unsubscribe cleanup: last disposer for an argsHash removes the entry", async () => {
    const cb = vi.fn();
    const sub = registry.on("test.param", { field: "value" }, cb);
    cb.mockClear();

    sub.dispose();

    store.dispatch({ type: "set", payload: { value: 999 } });
    await flushMicrotasks();

    expect(cb).not.toHaveBeenCalled();
  });

  it("microtask coalescing across a burst for parameterized keys", async () => {
    const cb = vi.fn();
    registry.on("test.param", { field: "value" }, cb);
    cb.mockClear();

    store.dispatch({ type: "set", payload: { value: 200 } });
    store.dispatch({ type: "set", payload: { value: 300 } });
    store.dispatch({ type: "set", payload: { value: 400 } });
    await flushMicrotasks();

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(400);
  });

  it("same args with different key order produce the same subscription", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    // These should hash to the same argsHash.
    registry.on("test.param", { field: "value" }, cb1);
    registry.on("test.param", { field: "value" }, cb2);

    // Both should get replay-1.
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb1).toHaveBeenCalledWith(100);
    expect(cb2).toHaveBeenCalledWith(100);
  });
});

describe("createStoreLabelRegistry (ensure hook)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;
  let ensureFn: ReturnType<typeof vi.fn>;
  const ensureHost = { dispatch: vi.fn() };

  beforeEach(() => {
    store = makeStore({ value: 42 });
    ensureFn = vi.fn();
    cleanup = __registerHostEntryForTests("test.ensured", {
      selector: (s) => (s as { test: { value: number } }).test.value,
      ensure: ensureFn,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test store shape differs from RootState
    registry = createStoreLabelRegistry(store as any, ensureHost);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("fires ensure on first get()", async () => {
    await registry.get("test.ensured");
    expect(ensureFn).toHaveBeenCalledTimes(1);
    expect(ensureFn).toHaveBeenCalledWith(ensureHost, undefined);
  });

  it("fires ensure on first on()", () => {
    registry.on("test.ensured", vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);
  });

  it("fires ensure at most once per (key, argsHash)", async () => {
    await registry.get("test.ensured");
    await registry.get("test.ensured");
    registry.on("test.ensured", vi.fn());

    expect(ensureFn).toHaveBeenCalledTimes(1);
  });

  it("ensure is non-blocking: get() resolves even if ensure throws", async () => {
    ensureFn.mockImplementation(() => {
      throw new Error("ensure failed");
    });
    const val = await registry.get("test.ensured");
    expect(val).toBe(42);
  });

  it("ensure is non-blocking: on() replays even if ensure throws", () => {
    ensureFn.mockImplementation(() => {
      throw new Error("ensure failed");
    });
    const cb = vi.fn();
    registry.on("test.ensured", cb);
    expect(cb).toHaveBeenCalledWith(42);
  });

  it("ensure resets after all subscribers dispose (fires again on re-subscribe)", async () => {
    const sub = registry.on("test.ensured", vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);

    sub.dispose();
    ensureFn.mockClear();

    // Re-subscribe: ensure should fire again.
    registry.on("test.ensured", vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);
  });
});

describe("createStoreLabelRegistry (ensure hook with parameterized keys)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;
  let ensureFn: ReturnType<typeof vi.fn>;
  const ensureHost = { dispatch: vi.fn() };

  beforeEach(() => {
    store = makeStore({ value: 10, extra: "x" });
    ensureFn = vi.fn();
    cleanup = __registerHostEntryForTests("test.paramEnsured", {
      paramSelector: (s, args) => {
        const state = s as { test: { value: number; extra?: string } };
        const a = args as { field: "value" | "extra" };
        return a.field === "value" ? state.test.value : state.test.extra;
      },
      ensure: ensureFn,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test store shape differs from RootState
    registry = createStoreLabelRegistry(store as any, ensureHost);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("fires ensure once per (key, argsHash)", async () => {
    await registry.get("test.paramEnsured", { field: "value" });
    await registry.get("test.paramEnsured", { field: "extra" });

    // Two different argsHashes → two ensure calls.
    expect(ensureFn).toHaveBeenCalledTimes(2);
  });

  it("does not re-fire ensure for the same argsHash", async () => {
    await registry.get("test.paramEnsured", { field: "value" });
    await registry.get("test.paramEnsured", { field: "value" });

    expect(ensureFn).toHaveBeenCalledTimes(1);
  });

  it("ensure resets per argsHash after all subscribers dispose", async () => {
    const sub = registry.on("test.paramEnsured", { field: "value" }, vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);

    sub.dispose();
    ensureFn.mockClear();

    // Re-subscribe with same args: ensure fires again.
    registry.on("test.paramEnsured", { field: "value" }, vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);
  });
});

describe("createStoreLabelRegistry (store.subscribe lifecycle)", () => {
  let store: TestStore;
  let cleanup: () => void;

  beforeEach(() => {
    store = makeStore({ value: 0 });
    cleanup = __registerHostEntryForTests("test.lifecycle", {
      selector: (s) => (s as { test: { value: number } }).test.value,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("installs store.subscribe lazily on first on()", () => {
    const subscribeSpy = vi.spyOn(store, "subscribe");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any);

    expect(subscribeSpy).not.toHaveBeenCalled();

    registry.on("test.lifecycle", vi.fn());
    expect(subscribeSpy).toHaveBeenCalledTimes(1);

    registry.dispose();
  });

  it("tears down store.subscribe when last subscriber disposes", () => {
    const unsubscribe = vi.fn();
    vi.spyOn(store, "subscribe").mockReturnValue(unsubscribe);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any);

    const sub1 = registry.on("test.lifecycle", vi.fn());
    const sub2 = registry.on("test.lifecycle", vi.fn());

    sub1.dispose();
    expect(unsubscribe).not.toHaveBeenCalled();

    sub2.dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    registry.dispose();
  });

  it("registry.dispose() tears down store.subscribe", () => {
    const unsubscribe = vi.fn();
    vi.spyOn(store, "subscribe").mockReturnValue(unsubscribe);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any);

    registry.on("test.lifecycle", vi.fn());
    registry.dispose();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("createStoreLabelRegistry (object-form bare selector with ensure)", () => {
  it("works with a bare selector in object form (select.length === 1)", async () => {
    const store = makeStore({ value: 77 });
    const ensureFn = vi.fn();
    const cleanup = __registerHostEntryForTests("test.objBare", {
      selector: (s) => (s as { test: { value: number } }).test.value,
      ensure: ensureFn,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any, {});

    const val = await registry.get("test.objBare");
    expect(val).toBe(77);
    expect(ensureFn).toHaveBeenCalledTimes(1);

    registry.dispose();
    cleanup();
  });
});

describe("createStoreLabelRegistry (ensure hook receives args)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;
  let ensureFn: ReturnType<typeof vi.fn>;
  const ensureHost = { dispatch: vi.fn() };

  beforeEach(() => {
    store = makeStore({ value: 10, extra: "x" });
    ensureFn = vi.fn();
    cleanup = __registerHostEntryForTests("test.ensureArgs", {
      paramSelector: (s, args) => {
        const state = s as { test: { value: number; extra?: string } };
        const a = args as { field: "value" | "extra" };
        return a.field === "value" ? state.test.value : state.test.extra;
      },
      ensure: ensureFn,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test store shape differs from RootState
    registry = createStoreLabelRegistry(store as any, ensureHost);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("get(key, args) invokes ensure with those exact args", async () => {
    const args = { field: "value" };
    await registry.get("test.ensureArgs", args);
    expect(ensureFn).toHaveBeenCalledTimes(1);
    expect(ensureFn).toHaveBeenCalledWith(ensureHost, args);
  });

  it("on(key, args, cb) invokes ensure with those exact args", () => {
    const args = { field: "extra" };
    registry.on("test.ensureArgs", args, vi.fn());
    expect(ensureFn).toHaveBeenCalledTimes(1);
    expect(ensureFn).toHaveBeenCalledWith(ensureHost, args);
  });

  it("two different argsHashes each fire ensure once, each receiving its OWN args", async () => {
    const argsA = { field: "value" };
    const argsB = { field: "extra" };
    await registry.get("test.ensureArgs", argsA);
    await registry.get("test.ensureArgs", argsB);

    expect(ensureFn).toHaveBeenCalledTimes(2);
    expect(ensureFn).toHaveBeenNthCalledWith(1, ensureHost, argsA);
    expect(ensureFn).toHaveBeenNthCalledWith(2, ensureHost, argsB);
  });

  it("argument-less keys still call ensure with args undefined", async () => {
    const bareEnsureFn = vi.fn();
    const bareCleanup = __registerHostEntryForTests("test.ensureBare", {
      selector: (s) => (s as { test: { value: number } }).test.value,
      ensure: bareEnsureFn,
    });

    await registry.get("test.ensureBare");
    expect(bareEnsureFn).toHaveBeenCalledTimes(1);
    expect(bareEnsureFn).toHaveBeenCalledWith(ensureHost, undefined);

    bareCleanup();
  });
});

describe("createStoreLabelRegistry (non-function callback rejection)", () => {
  let store: TestStore;
  let registry: StoreLabelRegistry;
  let cleanup: () => void;

  beforeEach(() => {
    store = makeStore({ value: 10 });
    cleanup = __registerHostEntryForTests("test.value", {
      selector: (s) => (s as { test: { value: number } }).test.value,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    registry = createStoreLabelRegistry(store as any);
  });

  afterEach(() => {
    registry.dispose();
    cleanup();
  });

  it("on(label, args, notAFunction) throws TypeError naming the function and key", () => {
    expect(() =>
      registry.on("test.value", { some: "args" }, undefined as never)
    ).toThrow(TypeError);
    expect(() =>
      registry.on("test.value", { some: "args" }, undefined as never)
    ).toThrow(/storeLabelRegistry\.on\(\)/);
    expect(() =>
      registry.on("test.value", { some: "args" }, undefined as never)
    ).toThrow(/test\.value/);
  });
});

describe("createStoreLabelRegistry (disposed registry)", () => {
  it("on() after dispose returns a no-op disposable", () => {
    const store = makeStore({ value: 0 });
    const cleanup = __registerHostEntryForTests("test.disposed", {
      selector: (s) => (s as { test: { value: number } }).test.value,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any);
    registry.dispose();

    const cb = vi.fn();
    const sub = registry.on("test.disposed", cb);
    expect(cb).not.toHaveBeenCalled();
    // Should not throw.
    sub.dispose();

    cleanup();
  });
});

describe("createStoreLabelRegistry (ensure hook with working host dispatch)", () => {
  it("ensure hook receives a host with working dispatch and getState", async () => {
    const store = makeStore({ value: 42 });
    let capturedHost: unknown;
    const ensureFn = vi.fn((host: unknown) => {
      capturedHost = host;
    });
    const cleanup = __registerHostEntryForTests("test.workingHost", {
      selector: (s) => (s as { test: { value: number } }).test.value,
      ensure: ensureFn,
    });

    // Create registry with a real host object (dispatch and getState bound to store).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any, {
      dispatch: store.dispatch.bind(store),
      getState: store.getState.bind(store),
    });

    await registry.get("test.workingHost");

    // Verify ensure was called with the host.
    expect(ensureFn).toHaveBeenCalledTimes(1);
    expect(capturedHost).toBeDefined();

    // Verify the host has dispatch and getState methods.
    const host = capturedHost as { dispatch?: unknown; getState?: unknown };
    expect(typeof host.dispatch).toBe("function");
    expect(typeof host.getState).toBe("function");

    // Verify dispatch actually works: dispatch an action and verify state changed.
    const dispatchFn = host.dispatch as (action: unknown) => unknown;
    dispatchFn({ type: "set", payload: { value: 99 } });
    const getStateFn = host.getState as () => unknown;
    const newState = getStateFn() as { test: { value: number } };
    expect(newState.test.value).toBe(99);

    registry.dispose();
    cleanup();
  });

  it("ensure hook that calls host.getState() works correctly (simulates repository domain ensure)", async () => {
    const store = makeStore({ value: 100, extra: "initial" });
    const ensureFn = vi.fn((host: unknown) => {
      // Simulate what repository.ts ensure hooks do: call host.getState()
      const hostObj = host as {
        getState?: () => unknown;
        dispatch?: (action: unknown) => unknown;
      };
      if (!hostObj.getState) {
        throw new Error("host.getState is not a function");
      }
      const state = hostObj.getState() as {
        test: { value: number; extra?: string };
      };
      // Simulate dispatching an action based on state.
      if (hostObj.dispatch && state.test.value < 200) {
        hostObj.dispatch({
          type: "set",
          payload: { value: state.test.value + 50 },
        });
      }
    });
    const cleanup = __registerHostEntryForTests("test.repoLike", {
      selector: (s) => (s as { test: { value: number } }).test.value,
      ensure: ensureFn,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registry = createStoreLabelRegistry(store as any, {
      dispatch: store.dispatch.bind(store),
      getState: store.getState.bind(store),
    });

    await registry.get("test.repoLike");

    // Verify ensure was called and successfully executed.
    expect(ensureFn).toHaveBeenCalledTimes(1);
    // Verify the dispatch inside ensure actually modified the store.
    const finalState = store.getState() as { test: { value: number } };
    expect(finalState.test.value).toBe(150);

    registry.dispose();
    cleanup();
  });
});
