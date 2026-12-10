// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDatabase,
  loadReduxState,
  saveReduxState,
  setStateSaveObserver,
  setupDatabase,
} from "../database";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "state-save-db-"));
  setupDatabase();
});

afterEach(() => {
  setStateSaveObserver(undefined);
  getDatabase()?.close();
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("state save observer", () => {
  it("reports stringify and write timings and the stored size", () => {
    const observer = vi.fn();
    setStateSaveObserver(observer);
    const state = { name: "é", list: [1, 2, 3] };

    saveReduxState(state);

    expect(observer).toHaveBeenCalledTimes(1);
    const timing = observer.mock.calls[0][0];
    expect(timing.bytes).toBe(Buffer.byteLength(JSON.stringify(state)));
    expect(timing.stringifyMs).toBeGreaterThanOrEqual(0);
    expect(timing.writeMs).toBeGreaterThanOrEqual(0);
    expect(loadReduxState()).toEqual(state);
  });

  it("still saves when the observer throws", () => {
    setStateSaveObserver(() => {
      throw new Error("observer");
    });

    expect(() => saveReduxState({ a: 1 })).not.toThrow();
    expect(loadReduxState()).toEqual({ a: 1 });
  });

  it("saves without an observer", () => {
    saveReduxState({ b: 2 });
    expect(loadReduxState()).toEqual({ b: 2 });
  });

  it("does not report a save that failed", () => {
    const observer = vi.fn();
    setStateSaveObserver(observer);
    getDatabase().close();

    expect(() => saveReduxState({ c: 3 })).toThrow();
    expect(observer).not.toHaveBeenCalled();
  });
});
