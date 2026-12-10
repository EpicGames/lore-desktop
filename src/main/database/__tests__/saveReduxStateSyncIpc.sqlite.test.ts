// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDatabase, initDbIPC, setupDatabase } from "../database";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

type SyncEvent = { returnValue?: unknown };

const syncSave = (payload: unknown): unknown => {
  const listeners: Record<string, (event: SyncEvent, arg: unknown) => void> =
    {};
  const ipcMain = {
    handle: () => undefined,
    on: (
      channel: string,
      listener: (event: SyncEvent, arg: unknown) => void
    ) => {
      listeners[channel] = listener;
    },
  } as unknown as Electron.IpcMain;
  initDbIPC(ipcMain);
  const event: SyncEvent = {};
  listeners[ipcEvent.SAVE_REDUX_STATE_SYNC](event, payload);
  return event.returnValue;
};

const sliceRows = () =>
  getDatabase()
    .prepare("SELECT slice, state FROM redux_state_slices ORDER BY slice")
    .all();

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "redux-sync-save-"));
  vi.mocked(log.error).mockClear();
  setupDatabase();
});

afterEach(() => {
  getDatabase().close();
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("SAVE_REDUX_STATE_SYNC handler", () => {
  it("writes a valid payload and replies ok", () => {
    expect(syncSave({ users: { list: {} } })).toEqual({ ok: true });

    expect(sliceRows()).toEqual([{ slice: "users", state: '{"list":{}}' }]);
  });

  it("rejects an unknown slice with a reply, writing nothing", () => {
    const reply = syncSave({ users: {}, revisions: {} });

    expect(reply).toEqual({ ok: false, error: expect.any(String) });
    expect(sliceRows()).toEqual([]);
    expect(log.error).toHaveBeenCalled();
  });

  it("replies when the write itself fails", () => {
    getDatabase().close();

    expect(syncSave({ users: {} })).toEqual({
      ok: false,
      error: expect.any(String),
    });
    expect(log.error).toHaveBeenCalled();
  });
});
