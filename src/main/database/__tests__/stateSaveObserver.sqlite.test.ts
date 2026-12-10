// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDatabase,
  loadReduxState,
  saveReduxStateSlices,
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
    const slices = { users: { name: "é" }, servers: { list: [1, 2, 3] } };

    saveReduxStateSlices(slices);

    expect(observer).toHaveBeenCalledTimes(1);
    const timing = observer.mock.calls[0][0];
    expect(timing.bytes).toBe(
      Buffer.byteLength(JSON.stringify(slices.users)) +
        Buffer.byteLength(JSON.stringify(slices.servers))
    );
    expect(timing.stringifyMs).toBeGreaterThanOrEqual(0);
    expect(timing.writeMs).toBeGreaterThanOrEqual(0);
    expect(loadReduxState()).toEqual(slices);
  });

  it("still saves when the observer throws", () => {
    setStateSaveObserver(() => {
      throw new Error("observer");
    });

    expect(() => saveReduxStateSlices({ users: { a: 1 } })).not.toThrow();
    expect(loadReduxState()).toEqual({ users: { a: 1 } });
  });

  it("saves without an observer", () => {
    saveReduxStateSlices({ users: { b: 2 } });
    expect(loadReduxState()).toEqual({ users: { b: 2 } });
  });

  it("does not report a save that failed", () => {
    const observer = vi.fn();
    setStateSaveObserver(observer);
    getDatabase().close();

    expect(() => saveReduxStateSlices({ users: { c: 3 } })).toThrow();
    expect(observer).not.toHaveBeenCalled();
  });

  it("does not report a save it rejected", () => {
    const observer = vi.fn();
    setStateSaveObserver(observer);

    expect(() => saveReduxStateSlices({ revisions: {} })).toThrow();
    expect(observer).not.toHaveBeenCalled();
  });
});
