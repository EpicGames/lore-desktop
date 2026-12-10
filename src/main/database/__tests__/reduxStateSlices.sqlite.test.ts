// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { PERSISTED_SLICE_KEYS } from "@shared/reduxStateSlices";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDatabase,
  loadReduxState,
  saveReduxStateSlices,
  setupDatabase,
} from "../database";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const SAVED = {
  global: { migrationVersion: 8, showOrgAndPersonalSections: false },
  auth: { list: { "https://lore.example": "token" } },
  branches: {
    list: { "repo-1": { local: { b1: { id: "b1", stack: [] } }, remote: {} } },
  },
  users: { list: { u1: { name: "Ada" } } },
  servers: { list: ["https://lore.example"], repositoriesCache: {} },
  repositories: {
    list: { k1: { id: "repo-1", repositoryPath: "/repos/game" } },
    lastLoadedRepositoryHash: "k1",
    currentUserOrgName: null,
    repoLastUpdated: {},
  },
  repositoryView: { byRepositoryPath: {} },
  pendingViewApply: null,
};

const sliceRows = () =>
  getDatabase()
    .prepare("SELECT slice, state FROM redux_state_slices ORDER BY slice")
    .all() as { slice: string; state: string }[];

const row0 = () =>
  getDatabase().prepare("SELECT state FROM redux_state WHERE id = 0").get() as
    | { state: string }
    | undefined;

// What the app wrote before the split: the whole persisted state in row 0.
function createPreSplitDatabase(state: unknown) {
  const db = new Database(path.join(userData.dir, "app_state.db"));
  db.prepare(
    `CREATE TABLE redux_state (
      id INTEGER PRIMARY KEY CHECK (id = 0),
      state TEXT NOT NULL CHECK (json_valid(state))
    )`
  ).run();
  db.prepare("INSERT INTO redux_state (id, state) VALUES (0, json(?))").run(
    JSON.stringify(state)
  );
  db.close();
}

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "redux-slices-db-"));
});

afterEach(() => {
  getDatabase()?.close();
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("redux_state_slices in SQLite", () => {
  it("f26999-1: stores each persisted slice in its own row", () => {
    setupDatabase();

    saveReduxStateSlices(SAVED);

    const rows = sliceRows();
    expect(rows.map((row) => row.slice)).toEqual(
      [...PERSISTED_SLICE_KEYS].sort()
    );
    for (const row of rows) {
      expect(JSON.parse(row.state)).toEqual(
        SAVED[row.slice as keyof typeof SAVED]
      );
    }
  });

  it("f26999-1: loading assembles the same state the single row restored", () => {
    createPreSplitDatabase(SAVED);
    setupDatabase();

    expect(sliceRows()).toHaveLength(PERSISTED_SLICE_KEYS.length);
    expect(loadReduxState()).toEqual(SAVED);
  });

  it("f26999-1: a save of one slice writes only that row", () => {
    setupDatabase();
    saveReduxStateSlices(SAVED);
    const before = sliceRows();

    saveReduxStateSlices({ users: { list: {} } });

    const after = sliceRows();
    for (const [i, row] of after.entries()) {
      if (row.slice === "users") {
        expect(JSON.parse(row.state)).toEqual({ list: {} });
      } else {
        expect(row).toEqual(before[i]);
      }
    }
    expect(loadReduxState()).toEqual({ ...SAVED, users: { list: {} } });
  });

  it("f26999-1: never writes the single row", () => {
    createPreSplitDatabase(SAVED);
    setupDatabase();
    const frozen = row0();

    saveReduxStateSlices({ global: { migrationVersion: 9 } });

    expect(row0()).toEqual(frozen);
  });

  it("f26999-1: falls back to the single row when there are no slice rows", () => {
    setupDatabase();
    getDatabase()
      .prepare("INSERT INTO redux_state (id, state) VALUES (0, json(?))")
      .run(JSON.stringify(SAVED));

    expect(sliceRows()).toEqual([]);
    expect(loadReduxState()).toEqual(SAVED);
  });

  it("f26999-1: loads an empty object when nothing is saved", () => {
    setupDatabase();

    expect(loadReduxState()).toEqual({});
  });

  it("f26999-1: ignores a slice row this build does not persist", () => {
    setupDatabase();
    saveReduxStateSlices({ users: SAVED.users });
    getDatabase()
      .prepare("INSERT INTO redux_state_slices (slice, state) VALUES (?, ?)")
      .run("fromANewerBuild", "{}");

    expect(loadReduxState()).toEqual({ users: SAVED.users });
  });

  it("f26999-1: a slice that fails to serialize rolls back the whole save", () => {
    setupDatabase();
    saveReduxStateSlices(SAVED);
    const before = sliceRows();

    expect(() =>
      saveReduxStateSlices({
        global: { migrationVersion: 9 },
        users: { count: BigInt(1) },
      })
    ).toThrow(/BigInt/);

    expect(sliceRows()).toEqual(before);
  });

  it.each([
    ["an unknown slice", { users: {}, revisions: {} }],
    ["a prototype key", JSON.parse('{"users":{},"__proto__":{}}')],
    ["a slice with no value", { users: undefined }],
    ["an array", [{}]],
    ["null", null],
    ["a string", "users"],
  ])("f26999-1: rejects %s and writes nothing", (_label, payload) => {
    setupDatabase();

    expect(() => saveReduxStateSlices(payload)).toThrow();
    expect(sliceRows()).toEqual([]);
  });
});
