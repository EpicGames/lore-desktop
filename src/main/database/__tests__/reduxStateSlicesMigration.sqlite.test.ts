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
import { splitReduxStateIntoSlices } from "../reduxStateSlicesMigration";

import type { Database as SQLiteDB } from "better-sqlite3";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const SAVED = {
  global: { migrationVersion: 8 },
  auth: { list: { "https://lore.example": "token" } },
  branches: { list: { "repo-1": { local: {}, remote: {} } } },
  users: { list: { u1: { name: "Ada" } } },
  servers: { list: [], repositoriesCache: {} },
  repositories: { list: {}, lastLoadedRepositoryHash: "", repoLastUpdated: {} },
  repositoryView: { byRepositoryPath: {} },
  pendingViewApply: null,
};
const SAVED_ROW = JSON.stringify(SAVED);

const others: SQLiteDB[] = [];

const dbPath = () => path.join(userData.dir, "app_state.db");

// Another app instance sharing the same app_state.db.
const openInstance = (): SQLiteDB => {
  const db = new Database(dbPath());
  db.pragma("journal_mode = WAL");
  others.push(db);
  return db;
};

function createPreSplitDatabase() {
  const db = new Database(dbPath());
  db.prepare(
    `CREATE TABLE redux_state (
      id INTEGER PRIMARY KEY CHECK (id = 0),
      state TEXT NOT NULL CHECK (json_valid(state))
    )`
  ).run();
  db.prepare("INSERT INTO redux_state (id, state) VALUES (0, ?)").run(
    SAVED_ROW
  );
  db.close();
}

const createSliceTable = (db: SQLiteDB) =>
  db
    .prepare(
      `CREATE TABLE IF NOT EXISTS redux_state_slices (
        slice TEXT PRIMARY KEY,
        state TEXT NOT NULL CHECK (json_valid(state))
      )`
    )
    .run();

const sliceRows = (db: SQLiteDB) =>
  db
    .prepare("SELECT slice, state FROM redux_state_slices ORDER BY slice")
    .all() as { slice: string; state: string }[];

const row0 = (db: SQLiteDB) =>
  (
    db.prepare("SELECT state FROM redux_state WHERE id = 0").get() as {
      state: string;
    }
  ).state;

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "redux-split-db-"));
});

afterEach(() => {
  for (const db of others.splice(0)) db.close();
  getDatabase()?.close();
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("splitReduxStateIntoSlices", () => {
  it("f26999-4: splits the single saved row into slice rows without losing state", () => {
    createPreSplitDatabase();

    setupDatabase();

    expect(sliceRows(getDatabase()).map((row) => row.slice)).toEqual(
      [...PERSISTED_SLICE_KEYS].sort()
    );
    expect(loadReduxState()).toEqual(SAVED);
  });

  it("f26999-4: keeps the single row, so a downgraded build still restores", () => {
    createPreSplitDatabase();
    setupDatabase();

    saveReduxStateSlices({
      users: { list: {} },
      global: { migrationVersion: 9 },
    });

    expect(row0(getDatabase())).toBe(SAVED_ROW);
  });

  it("f26999-4: does not split again once slices are saved", () => {
    createPreSplitDatabase();
    setupDatabase();
    saveReduxStateSlices({ users: { list: {} } });
    getDatabase().close();

    setupDatabase();

    expect(loadReduxState()).toEqual({ ...SAVED, users: { list: {} } });
  });

  it("f26999-4: carries only the persisted slices", () => {
    const db = openInstance();
    db.prepare(
      "CREATE TABLE redux_state (id INTEGER PRIMARY KEY, state TEXT NOT NULL)"
    ).run();
    db.prepare("INSERT INTO redux_state (id, state) VALUES (0, ?)").run(
      JSON.stringify({ users: SAVED.users, revisions: { list: { r: 1 } } })
    );
    createSliceTable(db);

    splitReduxStateIntoSlices(db);

    expect(sliceRows(db)).toEqual([
      { slice: "users", state: JSON.stringify(SAVED.users) },
    ]);
  });

  it("f26999-4: leaves a single row that is not an object for the row fallback", () => {
    const db = openInstance();
    db.prepare(
      "CREATE TABLE redux_state (id INTEGER PRIMARY KEY, state TEXT NOT NULL)"
    ).run();
    db.prepare("INSERT INTO redux_state (id, state) VALUES (0, ?)").run("[1]");
    createSliceTable(db);

    splitReduxStateIntoSlices(db);

    expect(sliceRows(db)).toEqual([]);
  });

  it("f26999-4: a second instance starting after the first split changes nothing", () => {
    createPreSplitDatabase();
    setupDatabase();
    // The first instance's renderer has saved since its split.
    saveReduxStateSlices({ users: { list: {} } });

    const second = openInstance();
    createSliceTable(second);
    splitReduxStateIntoSlices(second);

    expect(loadReduxState()).toEqual({ ...SAVED, users: { list: {} } });
    expect(row0(second)).toBe(SAVED_ROW);
  });

  it("f26999-4: two instances splitting at once write one set of slices", () => {
    createPreSplitDatabase();
    const first = openInstance();
    const second = openInstance();
    createSliceTable(first);
    second.pragma("busy_timeout = 0");

    // The first holds the write lock mid-split; the second must not read the
    // table as empty and split on top of it.
    first.prepare("BEGIN IMMEDIATE").run();
    expect(() => splitReduxStateIntoSlices(second)).toThrow(/locked|busy/i);
    splitReduxStateIntoSlices(first);
    first
      .prepare(
        "UPDATE redux_state_slices SET state = json(?) WHERE slice = 'users'"
      )
      .run(JSON.stringify({ list: {} }));
    first.prepare("COMMIT").run();

    splitReduxStateIntoSlices(second);

    const rows = sliceRows(second);
    expect(rows).toHaveLength(PERSISTED_SLICE_KEYS.length);
    expect(
      Object.fromEntries(rows.map((row) => [row.slice, JSON.parse(row.state)]))
    ).toEqual({ ...SAVED, users: { list: {} } });
    expect(row0(second)).toBe(SAVED_ROW);
  });
});
