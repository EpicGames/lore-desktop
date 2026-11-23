// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addKnownRepository,
  backfillKnownRepositoryIdentity,
  findKnownRepositoryRecord,
  getDatabase,
  setupDatabase,
} from "../database";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// The identity rules live in SQL clauses, so these run against real SQLite
// rather than the fakes the registry tests use.
const first = { dev: "16777239", ino: "16" };
const second = { dev: "16777240", ino: "17" };

function createPreIdentityDatabase() {
  const db = new Database(path.join(userData.dir, "app_state.db"));
  db.prepare(
    `CREATE TABLE known_repositories (
      key TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      source TEXT NOT NULL,
      added_at INTEGER
    )`
  ).run();
  db.prepare(
    "INSERT INTO known_repositories (key, path, source, added_at) VALUES (?, ?, ?, ?)"
  ).run("legacy", "/repos/legacy", "confirmed", 1);
  db.close();
}

beforeEach(() => {
  userData.dir = fs.mkdtempSync(path.join(os.tmpdir(), "known-repos-db-"));
});

afterEach(() => {
  getDatabase()?.close();
  fs.rmSync(userData.dir, { recursive: true, force: true });
});

describe("known_repositories in SQLite", () => {
  it("migrates an old table, then backfills a legacy row once", () => {
    createPreIdentityDatabase();
    setupDatabase();

    expect(findKnownRepositoryRecord("legacy")).toEqual({
      path: "/repos/legacy",
      identity: null,
    });

    backfillKnownRepositoryIdentity("/repos/legacy", first);
    backfillKnownRepositoryIdentity("/repos/legacy", second);

    expect(findKnownRepositoryRecord("legacy")?.identity).toEqual(first);
  });

  it("stores the identity given at admission", () => {
    setupDatabase();

    addKnownRepository("k", "/repos/game", "dialog", first);

    expect(findKnownRepositoryRecord("k")).toEqual({
      path: "/repos/game",
      identity: first,
    });
  });

  it("replaces the identity on re-admission only when asked to", () => {
    setupDatabase();
    addKnownRepository("k", "/repos/game", "dialog", first);

    addKnownRepository("k", "/repos/game", "nested", second, false);
    expect(findKnownRepositoryRecord("k")?.identity).toEqual(first);

    addKnownRepository("k", "/repos/game", "cli", second, true);
    expect(findKnownRepositoryRecord("k")?.identity).toEqual(second);
    expect(
      getDatabase()
        .prepare("SELECT source FROM known_repositories WHERE key = ?")
        .get("k")
    ).toEqual({ source: "dialog" });
  });

  it("refreshes every key filed for the same path, and no other path", () => {
    setupDatabase();
    addKnownRepository("canonical", "/repos/game", "confirmed", first);
    addKnownRepository("legacy", "/repos/game", "confirmed", first);
    addKnownRepository("other", "/repos/other", "dialog", first);

    addKnownRepository("canonical", "/repos/game", "cli", second, true);

    expect(findKnownRepositoryRecord("canonical")?.identity).toEqual(second);
    expect(findKnownRepositoryRecord("legacy")?.identity).toEqual(second);
    expect(findKnownRepositoryRecord("other")?.identity).toEqual(first);
  });

  it("never clears an identity, nor replaces one filed under another path", () => {
    setupDatabase();
    addKnownRepository("k", "/repos/game", "dialog", first);

    addKnownRepository("k", "/repos/game", "cli", null, true);
    addKnownRepository("k", "/repos/elsewhere", "cli", second, true);

    expect(findKnownRepositoryRecord("k")).toEqual({
      path: "/repos/game",
      identity: first,
    });
  });
});
