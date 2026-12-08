// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import globalReducer, { initStore } from "../../slices/globalSlice";
import observabilityReducer, {
  consentChosen,
  consentPersisted,
  initialStateValue,
  observabilityLoaded,
} from "../../slices/observabilitySlice";
import { observabilityConsentMiddleware } from "../observabilityConsentMiddleware";

import type {
  ObservabilityConsentChoice,
  ObservabilityConsentSetResult,
} from "@shared/observability";

const { logWarn } = vi.hoisted(() => ({ logWarn: vi.fn() }));

vi.mock("electron-log/renderer", () => ({ default: { warn: logWarn } }));

const getObservabilityCapabilities = vi.fn();
const getObservabilityConsent = vi.fn();
const setObservabilityConsent = vi.fn();

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const saved = (
  choice: ObservabilityConsentChoice | undefined,
  ok = true
): ObservabilityConsentSetResult => ({
  state: { choice, dataListVersion: 1, needsPrompt: choice === undefined },
  saved: ok,
});

// Calls answered by hand, so the test controls when and in what order they settle.
function deferredCalls() {
  const calls: Array<{
    choice: ObservabilityConsentChoice;
    resolve: (result: ObservabilityConsentSetResult) => void;
    reject: (error: unknown) => void;
  }> = [];
  setObservabilityConsent.mockImplementation(
    (choice: ObservabilityConsentChoice) =>
      new Promise<ObservabilityConsentSetResult>((resolve, reject) => {
        calls.push({ choice, resolve, reject });
      })
  );
  return calls;
}

const makeStore = (remote = false) => {
  const seen: string[] = [];
  const persisted: unknown[] = [];
  const store = configureStore({
    reducer: { global: globalReducer, observability: observabilityReducer },
    preloadedState: { observability: { ...initialStateValue, remote } },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware()
        .prepend(() => (next) => (action) => {
          seen.push((action as { type: string }).type);
          if (consentPersisted.match(action)) persisted.push(action.payload);
          return next(action);
        })
        .concat(observabilityConsentMiddleware),
  });
  return { store, seen, persisted };
};

describe("observabilityConsentMiddleware", () => {
  beforeEach(() => {
    vi.stubGlobal("api", {
      getObservabilityCapabilities,
      getObservabilityConsent,
      setObservabilityConsent,
    });
    setObservabilityConsent.mockImplementation(async (choice: string) =>
      saved(choice as ObservabilityConsentChoice)
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("loads capabilities and consent on initStore", async () => {
    getObservabilityCapabilities.mockResolvedValue({ remote: true });
    getObservabilityConsent.mockResolvedValue({ needsPrompt: true });
    const { store } = makeStore();

    store.dispatch(initStore());
    await flush();

    expect(store.getState().observability).toEqual({
      ...initialStateValue,
      remote: true,
      consentDialogOpen: true,
    });
  });

  it("dispatches nothing when a call rejects", async () => {
    getObservabilityCapabilities.mockRejectedValue(new Error("no handler"));
    getObservabilityConsent.mockResolvedValue({ needsPrompt: true });
    const { store, seen } = makeStore();

    store.dispatch(initStore());
    await flush();

    expect(seen).not.toContain(observabilityLoaded.type);
    expect(store.getState().observability).toEqual(initialStateValue);
  });

  it("dispatches nothing when the API is missing", async () => {
    vi.stubGlobal("api", {});
    const { store, seen } = makeStore();

    store.dispatch(initStore());
    await flush();

    expect(seen).not.toContain(observabilityLoaded.type);
  });

  it("saves the choice when remote", () => {
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));

    expect(setObservabilityConsent).toHaveBeenCalledExactlyOnceWith("granted");
  });

  it("never saves the choice when not remote", () => {
    const { store } = makeStore(false);

    store.dispatch(consentChosen("granted"));

    expect(setObservabilityConsent).not.toHaveBeenCalled();
  });

  it("warns when saving the choice fails", async () => {
    setObservabilityConsent.mockRejectedValue(new Error("boom"));
    const { store } = makeStore(true);

    store.dispatch(consentChosen("denied"));
    await flush();

    expect(logWarn).toHaveBeenCalledTimes(1);
  });

  it("stores main's answer once the call resolves", async () => {
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    await flush();

    expect(store.getState().observability).toMatchObject({
      choice: "granted",
      consentSaveFailed: false,
    });
  });

  it("reverts to the stored choice when main declines the grant", async () => {
    setObservabilityConsent.mockResolvedValue(saved("denied", false));
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    expect(store.getState().observability.choice).toBe("granted");
    await flush();

    expect(store.getState().observability).toMatchObject({
      choice: "denied",
      consentSaveFailed: true,
    });
  });

  it("marks the save failed and keeps the previous stored choice on rejection", async () => {
    getObservabilityCapabilities.mockResolvedValue({ remote: true });
    getObservabilityConsent.mockResolvedValue({
      choice: "denied",
      dataListVersion: 1,
      needsPrompt: false,
    });
    setObservabilityConsent.mockRejectedValue(new Error("no handler"));
    const { store } = makeStore(true);
    store.dispatch(initStore());
    await flush();

    store.dispatch(consentChosen("granted"));
    await flush();

    expect(store.getState().observability).toMatchObject({
      choice: "denied",
      consentSaveFailed: true,
    });
  });

  it("sends a second quick choice only after the first resolves", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("granted"));
    await flush();
    expect(calls.map((c) => c.choice)).toEqual(["granted"]);

    calls[0].resolve(saved("granted"));
    await flush();
    expect(calls.map((c) => c.choice)).toEqual(["granted", "granted"]);

    calls[1].resolve(saved("granted"));
    await flush();
    expect(setObservabilityConsent).toHaveBeenCalledTimes(2);
    expect(store.getState().observability.choice).toBe("granted");
  });

  it("sends only the latest of several queued choices", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("granted"));
    await flush();
    expect(calls.map((c) => c.choice)).toEqual(["granted"]);

    calls[0].resolve(saved("granted"));
    await flush();

    expect(calls.map((c) => c.choice)).toEqual(["granted", "granted"]);
  });

  it("queues a grant made after a deny behind the in-flight grant", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));
    store.dispatch(consentChosen("granted"));
    await flush();
    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);

    calls[0].resolve(saved("granted"));
    await flush();

    expect(calls.map((c) => c.choice)).toEqual([
      "granted",
      "denied",
      "granted",
    ]);
  });

  it("keeps a queued grant waiting when a deny answers before the in-flight grant", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));
    store.dispatch(consentChosen("granted"));
    await flush();

    calls[1].resolve(saved("denied"));
    await flush();
    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);

    calls[0].resolve({ ...saved("denied", false), declined: true });
    await flush();
    expect(calls.map((c) => c.choice)).toEqual([
      "granted",
      "denied",
      "granted",
    ]);
  });

  it("sends a deny at once while a grant is still in flight", async () => {
    const calls = deferredCalls();
    const { store, persisted } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));

    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);

    calls[1].resolve(saved("denied"));
    calls[0].resolve({ ...saved("denied", false), declined: true });
    await flush();
    expect(persisted).toEqual([{ choice: "denied", saved: true }]);
    expect(store.getState().observability.choice).toBe("denied");
  });

  it("clears a queued grant when a deny follows it", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));
    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);

    calls[0].resolve({ ...saved("denied", false), declined: true });
    calls[1].resolve(saved("denied"));
    await flush();

    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);
    expect(store.getState().observability.choice).toBe("denied");
  });

  it("treats a declined grant as saved", async () => {
    setObservabilityConsent.mockResolvedValue({
      ...saved("denied", false),
      declined: true,
    });
    const { store, persisted } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    await flush();

    expect(persisted).toEqual([{ choice: "denied", saved: true }]);
    expect(store.getState().observability).toMatchObject({
      choice: "denied",
      consentSaveFailed: false,
    });
  });

  it("still reports a real save failure", async () => {
    setObservabilityConsent.mockResolvedValue(saved("denied", false));
    const { store, persisted } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    await flush();

    expect(persisted).toEqual([{ choice: "denied", saved: false }]);
    expect(store.getState().observability.consentSaveFailed).toBe(true);
  });

  it("does not let an older answer override a newer choice", async () => {
    const calls = deferredCalls();
    const { store, seen } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));
    calls[0].resolve(saved("granted"));
    await flush();

    expect(seen).not.toContain(consentPersisted.type);
    expect(store.getState().observability.choice).toBe("denied");

    calls[1].resolve(saved("denied"));
    await flush();
    expect(seen.filter((type) => type === consentPersisted.type)).toHaveLength(
      1
    );
    expect(store.getState().observability.choice).toBe("denied");
  });

  it("keeps sending after a rejected call", async () => {
    const calls = deferredCalls();
    const { store } = makeStore(true);

    store.dispatch(consentChosen("granted"));
    store.dispatch(consentChosen("denied"));
    calls[0].reject(new Error("boom"));
    await flush();

    expect(calls.map((c) => c.choice)).toEqual(["granted", "denied"]);
  });
});
