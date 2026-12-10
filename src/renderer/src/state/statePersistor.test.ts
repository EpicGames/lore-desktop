// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { selectPersistableState } from "./selectPersistableState";
import { statePersist } from "./statePersistor";
import { store } from "./store";

import type { RootState } from "./store";

vi.mock("electron-log/renderer", () => ({
  default: { debug: vi.fn() },
}));

// The real store builds the whole app on import and hangs tests.
vi.mock("./store", () => ({
  store: { getState: vi.fn() },
}));

vi.mock("./selectPersistableState", () => ({
  selectPersistableState: vi.fn(),
}));

type PersistableState = ReturnType<typeof selectPersistableState>;

const rootState = { marker: "root" } as unknown as RootState;
const persistable = { marker: "persistable" } as unknown as PersistableState;

describe("statePersist", () => {
  const originalApi = window.api;
  const saveReduxState = vi.fn();
  const recordObservability = vi.fn();

  const installApi = (overrides: Partial<typeof window.api>) => {
    window.api = { ...originalApi, ...overrides } as typeof window.api;
  };

  beforeEach(() => {
    saveReduxState.mockResolvedValue(undefined);
    installApi({ saveReduxState, recordObservability });
    vi.mocked(store.getState).mockReturnValue(rootState);
    vi.mocked(selectPersistableState).mockReturnValue(persistable);
  });

  afterEach(() => {
    window.api = originalApi;
    vi.resetAllMocks();
  });

  it("sends exactly one stateSaveSend with a finite non-negative sendMs", async () => {
    await statePersist();

    expect(recordObservability).toHaveBeenCalledOnce();
    const [payload] = recordObservability.mock.calls[0];
    expect(payload.kind).toBe("stateSaveSend");
    expect(Number.isFinite(payload.sendMs)).toBe(true);
    expect(payload.sendMs).toBeGreaterThanOrEqual(0);
  });

  it("saves the persistable slice of the store state", async () => {
    await statePersist();

    expect(selectPersistableState).toHaveBeenCalledWith(rootState);
    expect(saveReduxState).toHaveBeenCalledOnce();
    expect(saveReduxState).toHaveBeenCalledWith(persistable);
  });

  it("does not resolve until the save resolves", async () => {
    let resolveSave = (): void => undefined;
    saveReduxState.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSave = resolve;
      })
    );
    let settled = false;

    const persisting = statePersist().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    resolveSave();
    await persisting;
    expect(settled).toBe(true);
  });

  it("still resolves when recordObservability is missing", async () => {
    installApi({ saveReduxState, recordObservability: undefined });

    await expect(statePersist()).resolves.toBeUndefined();
    expect(saveReduxState).toHaveBeenCalledOnce();
  });

  it("still resolves when recordObservability throws", async () => {
    recordObservability.mockImplementation(() => {
      throw new Error("ipc down");
    });

    await expect(statePersist()).resolves.toBeUndefined();
    expect(saveReduxState).toHaveBeenCalledOnce();
  });
});
