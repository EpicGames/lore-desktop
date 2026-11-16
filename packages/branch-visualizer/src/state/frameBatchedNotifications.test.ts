// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore, createSlice } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";

import { frameBatchedNotificationsEnhancer } from "./frameBatchedNotifications";

const counterSlice = createSlice({
  name: "counter",
  initialState: { value: 0 },
  reducers: {
    increment: (state) => {
      state.value += 1;
    },
  },
});

const createTestStore = () =>
  configureStore({
    reducer: { counter: counterSlice.reducer },
    enhancers: (getDefaultEnhancers) =>
      getDefaultEnhancers().concat(frameBatchedNotificationsEnhancer),
  });

// RTK's autoBatchEnhancer composes outside this one and hands the inner store a fresh
// closure per subscribe call, so through createTestStore every registration already looks
// distinct. Dropping it exposes this enhancer's own subscribe, which is what the
// per-registration tests below are about.
const createStoreWithoutAutoBatch = () =>
  configureStore({
    reducer: { counter: counterSlice.reducer },
    enhancers: (getDefaultEnhancers) =>
      getDefaultEnhancers({ autoBatch: false }).concat(
        frameBatchedNotificationsEnhancer
      ),
  });

// Resolves after the enhancer's pending flush: it queued its callback on the same
// (rAF or setTimeout) queue first, and both queues are FIFO. Mirrors the enhancer's
// own env check so this works in the node and jsdom test projects alike.
const afterFlush = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });

describe("frameBatchedNotificationsEnhancer", () => {
  it("Should notify a listener once for many dispatches in the same frame", async () => {
    const store = createTestStore();
    const listener = vi.fn();
    store.subscribe(listener);

    for (let i = 0; i < 100; i += 1) {
      store.dispatch(counterSlice.actions.increment());
    }

    expect(listener).not.toHaveBeenCalled();

    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("Should notify again on the next frame", async () => {
    const store = createTestStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();
    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("Should expose current state synchronously after dispatch", () => {
    const store = createTestStore();

    store.dispatch(counterSlice.actions.increment());
    expect(store.getState().counter.value).toBe(1);

    store.dispatch(counterSlice.actions.increment());
    expect(store.getState().counter.value).toBe(2);
  });

  it("Should not call a listener unsubscribed before the flush", async () => {
    const store = createTestStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.dispatch(counterSlice.actions.increment());
    unsubscribe();

    await afterFlush();

    expect(listener).not.toHaveBeenCalled();
  });

  it("Should keep notifying remaining listeners after one unsubscribes", async () => {
    const store = createTestStore();
    const kept = vi.fn();
    const dropped = vi.fn();
    const unsubscribe = store.subscribe(dropped);
    store.subscribe(kept);

    store.dispatch(counterSlice.actions.increment());
    unsubscribe();
    await afterFlush();

    expect(dropped).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("Should allow subscribing during a flush without calling the new listener in that flush", async () => {
    const store = createTestStore();
    const lateListener = vi.fn();
    const listener = vi.fn(() => {
      store.subscribe(lateListener);
    });
    store.subscribe(listener);

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(lateListener).not.toHaveBeenCalled();

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(lateListener).toHaveBeenCalledTimes(1);
  });

  // Redux treats each subscribe call as its own registration. Nothing in the app
  // subscribes the same closure twice today, so these two guard the contract rather
  // than cover a live bug.
  it("Should notify a listener once per subscribe call when subscribed twice", async () => {
    const store = createStoreWithoutAutoBatch();
    const listener = vi.fn();
    const unsubscribeFirst = store.subscribe(listener);
    store.subscribe(listener);

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribeFirst();
    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("Should ignore a repeated unsubscribe and keep the other registration", async () => {
    const store = createStoreWithoutAutoBatch();
    const listener = vi.fn();
    const unsubscribeFirst = store.subscribe(listener);
    store.subscribe(listener);

    expect(() => {
      unsubscribeFirst();
      unsubscribeFirst();
    }).not.toThrow();

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  // The unsubscribe tests above all run before a flush; this one runs during it,
  // which is the only case the `active` re-check in flush exists for.
  it("Should not notify a listener unsubscribed during the flush", async () => {
    const store = createStoreWithoutAutoBatch();
    let unsubscribeB = () => {};
    const b = vi.fn();
    store.subscribe(() => unsubscribeB());
    unsubscribeB = store.subscribe(b);

    store.dispatch(counterSlice.actions.increment());
    await afterFlush();

    expect(b).not.toHaveBeenCalled();
  });
});
