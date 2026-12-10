// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  initDbIPC,
  loadAppSettings,
  saveAppSettings,
  setupDatabase,
} from "../database";

const { stored } = vi.hoisted(() => ({
  stored: { settings: undefined as string | undefined },
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/fake-user-data" },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// better-sqlite3 is built for Electron's ABI and cannot load under vitest, so
// this records the app_settings row in memory.
vi.mock("better-sqlite3", () => ({
  default: class {
    pragma() {
      return [{ name: "user_disabled" }, { name: "dev" }, { name: "ino" }];
    }
    prepare(sql: string) {
      return {
        run: (json?: string) => {
          if (sql.includes("INSERT INTO app_settings")) stored.settings = json;
        },
        all: () => [],
        get: () =>
          sql.includes("SELECT settings FROM app_settings") && stored.settings
            ? { settings: stored.settings }
            : undefined,
      };
    }
    transaction(fn: () => void) {
      return Object.assign(() => fn(), { immediate: () => fn() });
    }
  },
}));

type Handler = (event: unknown, ...args: unknown[]) => unknown;

const registerHandlers = () => {
  const handlers: Record<string, Handler> = {};
  const ipcMain = {
    handle: (channel: string, handler: Handler) => {
      handlers[channel] = handler;
    },
    on: () => undefined,
  } as unknown as Electron.IpcMain;
  initDbIPC(ipcMain);
  return handlers;
};

beforeEach(() => {
  stored.settings = undefined;
  vi.mocked(log.warn).mockClear();
  setupDatabase();
});

describe("app settings merge", () => {
  it("keeps consent when a later save carries only window size", () => {
    saveAppSettings({ observabilityConsent: "granted" });
    saveAppSettings({ width: 800 });

    expect(loadAppSettings()).toEqual({
      observabilityConsent: "granted",
      width: 800,
    });
  });

  it("overwrites keys the incoming object carries", () => {
    saveAppSettings({ width: 800, height: 600 });
    saveAppSettings({ width: 1024 });

    expect(loadAppSettings()).toEqual({ width: 1024, height: 600 });
  });

  it("drops consent keys sent through SAVE_APP_SETTINGS", () => {
    saveAppSettings({
      observabilityConsent: "denied",
      observabilityDataListVersion: 1,
    });
    const handlers = registerHandlers();

    handlers[ipcEvent.SAVE_APP_SETTINGS](
      {},
      {
        fileBrowserSidebarWidth: 300,
        observabilityConsent: "granted",
        observabilityDataListVersion: 99,
      }
    );

    expect(loadAppSettings()).toEqual({
      observabilityConsent: "denied",
      observabilityDataListVersion: 1,
      fileBrowserSidebarWidth: 300,
    });
  });

  it("drops performance keys from renderer SAVE_APP_SETTINGS payloads", () => {
    saveAppSettings({
      performanceSharedStorePath: "/safe/store",
      performanceUseBackgroundService: false,
    });
    const handlers = registerHandlers();

    handlers[ipcEvent.SAVE_APP_SETTINGS](
      {},
      {
        fileBrowserSidebarWidth: 280,
        performanceSharedStorePath: "/forged/path",
        performanceUseBackgroundService: true,
      }
    );

    expect(loadAppSettings()).toEqual({
      performanceSharedStorePath: "/safe/store",
      performanceUseBackgroundService: false,
      fileBrowserSidebarWidth: 280,
    });
  });

  it.each([null, undefined, "settings", 42, true, [{ width: 1 }]])(
    "ignores a %j payload from the renderer",
    (payload) => {
      saveAppSettings({ width: 800 });
      const handlers = registerHandlers();

      handlers[ipcEvent.SAVE_APP_SETTINGS]({}, payload);

      expect(loadAppSettings()).toEqual({ width: 800 });
      expect(log.warn).toHaveBeenCalledOnce();
    }
  );
});
