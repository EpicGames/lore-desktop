// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initDbIPC, setupDatabase } from "../database";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// better-sqlite3 is built for Electron's ABI and cannot load under vitest.
vi.mock("better-sqlite3", () => ({
  default: class {
    pragma() {
      return [{ name: "user_disabled" }];
    }
    transaction(fn: () => void) {
      return Object.assign(() => fn(), { immediate: () => fn() });
    }
    prepare(sql: string) {
      return {
        run: () => undefined,
        all: () => [],
        get: () =>
          sql.startsWith("SELECT state FROM redux_state")
            ? { state: '{"auth":{"list":{"r":"t"}},"global":{}}' }
            : undefined,
      };
    }
  },
}));

const registerHandlers = () => {
  const handlers: Record<string, () => unknown> = {};
  const ipcMain = {
    handle: (channel: string, handler: () => unknown) => {
      handlers[channel] = handler;
    },
    on: () => undefined,
  } as unknown as Electron.IpcMain;
  setupDatabase();
  initDbIPC(ipcMain);
  return handlers;
};

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "redux-backup-ipc-"));
});

afterEach(() => {
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("BACKUP_REDUX_STATE handler", () => {
  it("backs the stored row up into userData, without auth", () => {
    const handlers = registerHandlers();

    handlers[ipcEvent.BACKUP_REDUX_STATE]();

    const files = fs.readdirSync(userData.dir);
    expect(files).toEqual([
      expect.stringMatching(/^redux_state\.backup-.+\.json$/),
    ]);
    expect(
      JSON.parse(fs.readFileSync(path.join(userData.dir, files[0]), "utf8"))
    ).toEqual({ global: {} });
  });

  it("takes at most one backup per session, whatever the renderer asks", () => {
    const handlers = registerHandlers();

    handlers[ipcEvent.BACKUP_REDUX_STATE]();
    handlers[ipcEvent.BACKUP_REDUX_STATE]();
    handlers[ipcEvent.BACKUP_REDUX_STATE]();

    expect(fs.readdirSync(userData.dir)).toHaveLength(1);
  });
});
