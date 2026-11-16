// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bootStore } from "./bootStore";
import { stateLoader, subscribeStatePersist } from "./statePersistor";
import { store } from "./store";

const { startPlugins } = vi.hoisted(() => ({ startPlugins: vi.fn() }));

vi.mock("electron-log/renderer", () => ({
  default: { error: vi.fn(), debug: vi.fn() },
}));

vi.mock("./statePersistor", () => ({
  stateLoader: vi.fn(),
  subscribeStatePersist: vi.fn(),
}));

vi.mock("../plugins/RendererPluginRuntime", () => ({
  getRendererPluginRuntime: () => ({ start: startPlugins }),
}));

// The real store builds the whole app; boot only needs the loading gate.
vi.mock("./store", async () => {
  const { configureStore } = await import("@reduxjs/toolkit");
  const { default: globalReducer } = await import("./slices/globalSlice");
  return { store: configureStore({ reducer: { global: globalReducer } }) };
});

const originalApi = window.api;
const backupReduxState = vi.fn();

beforeEach(() => {
  vi.mocked(stateLoader).mockReset();
  vi.mocked(subscribeStatePersist).mockReset();
  startPlugins.mockReset().mockResolvedValue(undefined);
  backupReduxState.mockReset().mockResolvedValue(undefined);
  window.api = { backupReduxState } as unknown as typeof window.api;
});

afterEach(() => {
  window.api = originalApi;
});

describe("bootStore", () => {
  it("leaves the loading screen when the persisted state cannot be loaded", async () => {
    vi.mocked(stateLoader).mockRejectedValue(
      new Error("Invalid redux state JSON in SQLite")
    );

    await bootStore();

    expect(store.getState().global.storeInitialized).toBe(true);
    expect(subscribeStatePersist).toHaveBeenCalledOnce();
    expect(startPlugins).toHaveBeenCalledOnce();
  });

  it("does not start persisting until the backup has been taken", async () => {
    vi.mocked(stateLoader).mockRejectedValue(new Error("load failed"));
    let finishBackup = () => {};
    backupReduxState.mockReturnValue(
      new Promise<void>((resolve) => {
        finishBackup = resolve;
      })
    );

    const booted = bootStore();
    await vi.waitFor(() => expect(backupReduxState).toHaveBeenCalled());

    expect(subscribeStatePersist).not.toHaveBeenCalled();
    finishBackup();
    await booted;
    expect(subscribeStatePersist).toHaveBeenCalledOnce();
  });
});
